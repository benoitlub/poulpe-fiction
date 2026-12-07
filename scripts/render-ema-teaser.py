"""Finish the owner's Ema rush locally; no paid generation or publishing."""
import argparse, hashlib, json, os, pathlib, shutil, subprocess, wave

def run(args, **kw):
    return subprocess.run(args, check=True, **kw)

def probe(file):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(file)]))

def render(rush, cover, output, piper, model):
    output = pathlib.Path(output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    rush, cover, model = map(lambda p: pathlib.Path(p).resolve(), (rush, cover, model))
    if hashlib.sha256(model.read_bytes()).hexdigest() != '641d1ab097da2b81128c076810edb052b385decc8be3381814802a64a73baf99':
        raise ValueError('French voice model checksum mismatch')
    info = probe(rush)
    if float(info['format']['duration']) < 7.2:
        raise ValueError('Source rush too short')
    phrases = [
        'Le monde était parfait.',
        'Puis Ema a éternué.',
        'Une toute petite catastrophe… et soudain, plus rien ne se passe comme prévu.',
        'Découvrez Flûte et Re-Flûte !',
    ]
    cursor, captions, audio_files = 0.25, [], []
    for i, text in enumerate(phrases):
        file = output / f'voice-{i}.wav'
        run([piper,'--model',str(model),'--output_file',str(file)],input=text.encode(),stdout=subprocess.DEVNULL)
        duration = float(probe(file)['format']['duration'])
        captions.append((cursor, cursor + duration, text))
        audio_files.append(file)
        cursor += duration + 0.15
    if cursor > 14.8:
        raise ValueError('Narration exceeds 15-second edit')
    def stamp(t):
        return f'{int(t//3600)}:{int(t//60)%60:02}:{int(t)%60:02}.{round((t%1)*100):02}'
    lines = ['[Script Info]','PlayResX: 1080','PlayResY: 1920','WrapStyle: 0','[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Default,DejaVu Sans,52,&H00FFFFFF,&H00FFFFFF,&H00221A12,&H99000000,-1,0,0,0,100,100,0,0,1,3,1,2,110,110,310,1',
      '[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
    import textwrap
    for start, end, text in captions:
        wrapped = r'\N'.join(textwrap.wrap(text, width=31))
        lines.append(f'Dialogue: 0,{stamp(start)},{stamp(end)},Default,,0,0,0,,{wrapped}')
    (output/'captions.ass').write_text('\n'.join(lines)+'\n')
    (output/'narration.txt').write_text('\n'.join(phrases)+'\n')
    (output/'cta.txt').write_text('Découvrez le roman\namzn.eu/d/04mModzU')
    args = ['ffmpeg','-v','error','-nostdin','-y','-threads','2','-i',str(rush),'-loop','1','-i',str(cover)]
    for file in audio_files:
        args += ['-i',str(file)]
    # Cut the source before its distorted cover; preserve the official artwork's ratio.
    filters = [
      '[0:v]trim=duration=7.2,setpts=PTS-STARTPTS,scale=1080:1920,setsar=1,fps=30[v0]',
      '[1:v]scale=900:1330:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:200:color=0xefe9dc,setsar=1,fps=30,trim=duration=7.8,setpts=PTS-STARTPTS[v1]',
      '[v0][v1]concat=n=2:v=1:a=0,subtitles=captions.ass,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile=cta.txt:expansion=none:fontsize=43:fontcolor=0x12313a:line_spacing=18:x=(w-text_w)/2:y=1570:enable=gte(t\\,11)[v]',
    ]
    labels = []
    for i, file in enumerate(audio_files):
        filters.append(f'[{i+2}:a]aformat=sample_rates=48000:channel_layouts=mono,apad=pad_dur=0.15[a{i}]')
        labels.append(f'[a{i}]')
    filters.append(''.join(labels)+f'concat=n={len(labels)}:v=0:a=1,adelay=250,apad,atrim=duration=15[a]')
    args += ['-filter_complex_threads','1','-filter_complex',';'.join(filters),'-map','[v]','-map','[a]',
      '-t','15','-c:v','libx264','-threads','2','-preset','fast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',str(output/'flute-et-reflute-teaser.mp4')]
    run(args,cwd=output)
    result=probe(output/'flute-et-reflute-teaser.mp4')
    video=next(s for s in result['streams'] if s['codec_type']=='video')
    if (video['width'],video['height'])!=(1080,1920) or abs(float(result['format']['duration'])-15)>0.1:
        raise ValueError('Render verification failed')
    run(['ffmpeg','-v','error','-i',str(output/'flute-et-reflute-teaser.mp4'),'-f','null','-'])
    report={'status':'render-verified','sourceSha256':hashlib.sha256(rush.read_bytes()).hexdigest(),
      'outputSha256':hashlib.sha256((output/'flute-et-reflute-teaser.mp4').read_bytes()).hexdigest(),
      'durationSeconds':15,'width':1080,'height':1920,'sourceCutAt':7.2,'officialCoverRestored':True,
      'narration':'Local Piper fr_FR-siwis-medium','voiceLicense':'CC-BY-4.0; SIWIS, University of Edinburgh; Piper fr_FR-siwis-medium',
      'captions': [{'start':a,'end':b,'text':c} for a,b,c in captions],
      'paidGenerationCalls':0,'publicationEnabled':False,'publicationAttempted':False}
    (output/'render-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    shutil.copyfile(model.parent/'MODEL_CARD',output/'VOICE-MODEL-CARD.txt')
    return report

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('rush');p.add_argument('cover');p.add_argument('output')
    p.add_argument('--piper',default=os.getenv('PIPER_BIN','piper'))
    p.add_argument('--model',default=os.getenv('PIPER_MODEL'))
    a=p.parse_args()
    print(json.dumps(render(a.rush,a.cover,a.output,a.piper,a.model),ensure_ascii=False))
