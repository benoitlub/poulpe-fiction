import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {bookCatalogue,canonicalBook,catalogueIssues,mediaChoices} from './gerard-book-catalog.mjs';

/** All unknown measurements stay null; KDP is a separate, unattributed observation. */
export function recordBookCampaign(journal,event,{now=new Date().toISOString()}={}) {
 const simulated=event.simulated===true;
 const receipt=event.receipt??{};
 const evidence=event.evidence?.verified===true&&typeof event.evidence.source==='string'&&Boolean(event.evidence.checkedAt);
 const postId=evidence&&typeof receipt.postId==='string'&&receipt.postId.trim()?receipt.postId:null;
 const postUrl=evidence&&/^https:\/\//.test(receipt.postUrl??'')?receipt.postUrl:null;
 const published=!simulated&&postId&&postUrl&&receipt.status==='confirmed-published'&&receipt.published===true;
 const scheduled=!simulated&&postId&&receipt.publicationDate&&receipt.status==='confirmed-scheduled'&&receipt.scheduled===true;
 const status=simulated?'simulated':published?'published':scheduled?'scheduled':event.status==='failed'?'failed':event.status==='awaiting-approval'?'awaiting-approval':receipt.status&&receipt.status!=='not-attempted'?'awaiting-confirmation':'draft';
 const metric=key=>evidence&&!simulated&&typeof event.metrics?.[key]==='number'&&Number.isFinite(event.metrics[key])&&event.metrics[key]>=0?event.metrics[key]:null;
 const row={bookId:event.bookId,contentId:event.contentId,date:now,channel:event.channel??null,status,
   postId:simulated?null:postId,postUrl:simulated?null:postUrl,publicationDate:scheduled?receipt.publicationDate:null,
   media:event.media??null,metrics:{reach:metric('reach'),interactions:metric('interactions'),clicks:metric('clicks')},
   kdp:{sales:null,royalties:null,source:null,checkedAt:null,attribution:'not-established'},
   errors:event.errors??[],source:simulated?'deterministic-regression':event.evidence?.source??'local-editorial-preparation',
   checkedAt:simulated?null:event.evidence?.checkedAt??null};
 const entries=[...(journal?.entries??[])];
 const previous=entries.findIndex(item=>item.bookId===row.bookId&&item.contentId===row.contentId&&item.channel===row.channel);
 if(previous>=0){
  const old=entries[previous];
  if(['published','scheduled'].includes(old.status)&&!['published','scheduled'].includes(status))return journal;
  entries[previous]={...old,...row,metrics:Object.fromEntries(Object.entries(row.metrics).map(([key,value])=>[key,value??old.metrics?.[key]??null]))};
 }else entries.push(row);
 return {...journal,contract:'gerard-book-campaign-journal-v1',entries};
}

export function recordKdpObservation(journal,observation) {
 if(observation.verified!==true||!observation.source||!observation.checkedAt||!Number.isInteger(observation.sales)||observation.sales<0)throw Error('KDP_EVIDENCE_REQUIRED');
 const entry={bookId:observation.bookId,date:observation.date,sales:observation.sales,royalties:observation.royalties??null,source:observation.source,checkedAt:observation.checkedAt,attributedContentId:null};
 return {...journal,kdpObservations:[...(journal.kdpObservations??[]),entry]};
}

export function prepareBookPilot({catalogue=bookCatalogue}={}) {
 const book=canonicalBook('flute-et-reflute',catalogue);
 if(!book)throw Error('PILOT_BOOK_NOT_IN_CATALOG');
 const angles=['hook','author-library','right-to-mistakes'];
 const title=book.subtitle?`${book.title} — ${book.subtitle}`:book.title;
 return {contract:'operation-lecteurs-pilot-v1',bookId:book.id,publishingEnabled:false,
   source:book.source,commercialAvailabilityVerified:book.availability.independentlyVerified,
   posts:angles.map(angle=>{
    const copy=book.campaignDrafts?.find(item=>item.id===angle)??book.fallbacks.find(item=>item.id===angle&&item.approved);
    if(!copy)throw Error('PILOT_COPY_MISSING');
    const mediaKind=copy.mediaKind??'official-cover';
    const photo=book.media.photos.find(item=>item.approved&&item.role===(mediaKind==='library-photo'?'library':'book')&&/^https:\/\//.test(item.url));
    const media=mediaKind==='official-cover'?mediaChoices(book).find(item=>item.kind==='official-cover')??null:photo?{kind:'approved-photo',url:photo.url}:null;
    const blockers=[...catalogueIssues(book)];
    if(!copy.approved)blockers.push('COPY_REQUIRES_HUMAN_REVIEW');
    if(!media)blockers.push(mediaKind==='library-photo'?'APPROVED_LIBRARY_PHOTO_REQUIRED':'AUTHOR_TEXT_CHANNEL_OR_BOOK_PHOTO_REQUIRED');
    return {contentId:`lecteurs-${book.id}-${angle}-v1`,angle,text:title+'\n\n'+copy.text,
      status:'awaiting-approval',media,destination:book.verifiedMapping?book.url:null,
      destinationCandidate:book.providedUrl??book.url,network:media?'instagram':'author-text-channel-to-verify',
      suggestedDayOffset:copy.dayOffset??angles.indexOf(angle)*7,blockers,approval:{status:'pending'},humanVeto:false,
      authorizationPolicy:{externalAction:'requires-human-approval'},dryRun:true};
   })};
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
 if(process.argv[2]!=='--dry-run')throw Error('This command only prepares a dry run. No publishing mode exists.');
 const pilot=prepareBookPilot();
 let journal={entries:[]};
 for(const post of pilot.posts)journal=recordBookCampaign(journal,{...post,bookId:pilot.bookId,channel:post.network,simulated:true});
 const path=process.argv[3];
 const proof={...pilot,simulation:true,journal,externalPublicationCalls:0,paidGenerationCalls:0};
 if(path)await writeFile(path,JSON.stringify(proof,null,2)+'\n');
 else console.log(JSON.stringify(proof,null,2));
}
