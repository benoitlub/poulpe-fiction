import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
export const bookCatalogue = (()=>{try {const data=JSON.parse(readFileSync(new URL('../garden/book-catalog.json',import.meta.url),'utf8'));if(!Array.isArray(data.references))throw Error('invalid-catalogue');return data;}catch{return {version:2,references:[],status:'catalogue-unavailable'};}})();
export const canonicalBook = (id,catalogue=bookCatalogue) => catalogue.references.find(book=>[book.id,book.seedId,...(book.aliases??[])].includes(id));
export const approvedMedia = book => [book.media?.cover,...(book.media?.photos??[])].filter(item=>item?.approved && /^https:\/\//.test(item.url));
const validCatalogue = value => value?.contract==='author-book-editorial-catalog-v1' && Array.isArray(value.references) &&
 value.references.length>0 && new Set(value.references.map(book=>book.id)).size===value.references.length &&
 value.references.every(book=>/^[a-z0-9][a-z0-9-]+$/.test(book.id??'') && book.seedId===book.id &&
  Array.isArray(book.aliases)&&Array.isArray(book.fallbacks)&&Array.isArray(book.media?.photos)&&book.editorial&&book.rules&&book.source?.pageId);
export async function resolvePublisherCatalogue({publisherUrl,fetchImpl=fetch,cache={}}={}) {
 const local=validCatalogue(cache._catalogue?.catalogue)?cache._catalogue.catalogue:bookCatalogue;
 const fallback=reason=>({catalogue:local,source:{kind:'validated-local-snapshot',stale:true,reason}});
 try {
  const base=new URL(publisherUrl);if(base.protocol!=='https:')return fallback('PUBLISHER_HTTPS_REQUIRED');
  const response=await fetchImpl(new URL('/api/social/books/catalog',base),{signal:AbortSignal.timeout(20000)});
  const data=await response.json();
  if(!response.ok||data.contract!=='publisher-books-catalog-v1'||!validCatalogue(data.catalogue))return fallback('PUBLISHER_CATALOG_UNCONFIRMED');
  const result={catalogue:data.catalogue,source:{kind:'publisher-reviewed-catalogue',stale:false,checkedAt:new Date().toISOString()}};
  cache._catalogue=result;return result;
 }catch{return fallback('PUBLISHER_CATALOG_UNAVAILABLE');}
}
/** Cache only a response read with Publisher's integration; retain a veto across outages. */
export async function resolvePublisherBook(book,{publisherUrl,fetchImpl=fetch,cache={},now=new Date()}={}) {
 const cached=cache[book.id];
 const fallback=reason=>({book:cached?.book??book,source:{kind:'validated-local-snapshot',stale:true,reason,
   checkedAt:now.toISOString(),snapshotEditedAt:(cached?.book??book).source.lastEditedAt,
   ageDays:Math.max(0,Math.floor((now-Date.parse((cached?.book??book).source.lastEditedAt))/86400000))}});
 try {
  const base=new URL(publisherUrl);if(base.protocol!=='https:')return fallback('PUBLISHER_HTTPS_REQUIRED');
  const response=await fetchImpl(new URL('/api/social/books/catalog/'+encodeURIComponent(book.seedId),base),{signal:AbortSignal.timeout(20000)});
  const data=await response.json();
  if(!response.ok||data.book?.id!==book.id||data.book?.source?.pageId!==book.source.pageId||data.source?.integrationVerified!==true)
    return fallback('PUBLISHER_NOTION_READ_UNCONFIRMED');
  if(!data.book.editorial||!data.book.media||!data.book.rules||!Array.isArray(data.issues))return fallback('PUBLISHER_CATALOG_INVALID');
  // Changes to reviewed text cannot acquire editorial approval through a cache refresh.
  if(data.book.summary!==book.summary||JSON.stringify(data.book.fallbacks)!==JSON.stringify(book.fallbacks))data.book.editorial.approved=false;
  cache[book.id]=data;
  return data;
 }catch{return fallback('PUBLISHER_NOTION_READ_UNAVAILABLE');}
}
export function catalogueIssues(book,{network='instagram'}={}) {
 if(!book)return ['BOOK_NOT_IN_CATALOG'];
 const issues=[];
 if(!book.inScope)issues.push('BOOK_OUTSIDE_CAMPAIGN');
 if(!book.editorial?.approved||!book.editorial?.allowPromotion)issues.push('OWNER_VETO_OR_REVIEW_REQUIRED');
 if(book.availability?.status!=='available')issues.push('AVAILABILITY_UNCONFIRMED');
 if(!book.verifiedMapping||!book.asin||book.url!==`https://www.amazon.fr/dp/${book.asin}`)issues.push('DESTINATION_UNVERIFIED');
 if(!book.summary||!book.editorialAngle||!book.fallbacks?.some(copy=>copy.approved&&copy.text))issues.push('EDITORIAL_METADATA_MISSING');
 if(network!=='facebook'&&!approvedMedia(book).length)issues.push('APPROVED_MEDIA_REQUIRED');
 return issues;
}
/** Connector capability must be supplied by a verified channel, never inferred. */
export function mediaChoices(book,{network='instagram',textOnlyAllowed=false}={}) {
 const choices=approvedMedia(book).map(media=>({kind:media===book.media.cover?'official-cover':'approved-photo',url:media.url}));
 if(network==='facebook'&&textOnlyAllowed)choices.push({kind:'text-only',url:null});
 return choices;
}
export async function verifyBookMedia(url,{fetchImpl=fetch}={}) {
 if(new URL(url).protocol!=='https:')throw Error('BOOK_MEDIA_HTTPS_REQUIRED');
 const response=await fetchImpl(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('BOOK_MEDIA_UNAVAILABLE');
 const reader=response.body?.getReader();
 if(!reader)throw Error('BOOK_MEDIA_EMPTY');
 const {value}=await reader.read();await reader.cancel();const b=value??[];
 const image=(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)||(b.length>=8&&b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)||(b.length>=12&&String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP');
 if(!image)throw Error('BOOK_MEDIA_NOT_IMAGE');
 return {verified:true,checkedAt:new Date().toISOString(),url};
}
const confirmed=item=>['confirmed-scheduled','confirmed-published'].includes(item?.status)&&typeof item.postId==='string'&&Boolean(item.postId.trim());
export function reviewedCandidates(history=[],{catalogue=bookCatalogue,now=Date.now()}={}) {
 const candidates=[];
 for(const book of catalogue.references) {
  if(catalogueIssues(book).length)continue;
  const mediaOptions=approvedMedia(book);
  const previous=history.filter(item=>confirmed(item)&&canonicalBook(item.seedId,catalogue)?.id===book.id);
  if(previous.some(item=>now-Date.parse(item.publicationDate??item.at)<book.rules.minimumSpacingHours*3600000))continue;
  for(const media of mediaOptions) for(const copy of book.fallbacks.filter(copy=>copy.approved)) {
   const text=copy.text.includes(book.url)?copy.text:`${book.title}\n\n${copy.text}\n\n${book.url}`;
   const hash=createHash('sha256').update(JSON.stringify([book.seedId,text,media.url])).digest('hex').slice(0,20);
   const harvestId=`gerard-reviewed-${book.seedId}-${hash}`;
   if(history.some(item=>confirmed(item)&&(item.harvestId===harvestId||(item.copyText===text&&item.mediaUrl===media.url))))continue;
   candidates.push({book,count:previous.length,candidate:{status:'ready',harvestId,seedId:book.seedId,title:book.title,
    copy:{text,strategy:'reviewed-book-recovery'},media:{url:media.url,direct:true,official:media===book.media.cover,approved:true},
    compatibleNetworks:['instagram'],editorialRoute:{topic:'book',destination:{preferredProvider:'buffer',preferredAccount:'benoitlubert'}},
    transport:{provider:'buffer',draftOnly:true},provenance:{source:book.source.url,kind:'validated-catalogue-snapshot',generated:false,
      sourceEditedAt:book.source.lastEditedAt,snapshotAgeDays:Math.max(0,Math.floor((now-Date.parse(book.source.lastEditedAt))/86400000))},
    authorizationPolicy:{externalAction:'requires-human-approval'},approval:{status:'pending'},
    action:'hold-for-buffer-draft',delivery:{status:'not-attempted',publishingEnabled:false}}});
   break;
  }
 }
 return candidates.sort((a,b)=>a.count-b.count || (b.book.campaignPriority??0)-(a.book.campaignPriority??0)).map(({candidate})=>candidate);
}
