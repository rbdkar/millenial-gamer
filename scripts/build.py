"""Build the independent Millenial Gamer proposal; no secret or API data in Git."""
import os, json, re, shutil, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from html import escape
from decimal import Decimal, ROUND_HALF_UP, ROUND_DOWN
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'_site'
HANDLE='@TheMillenialGamer'
KNOWN={'WR3CNlFDFsQ','mrRTIg0iTXQ'} # confirmed regular videos from the original proposal


def api(resource, **params):
    key=os.environ.get('YOUTUBE_API_KEY','').strip()
    if not key: raise RuntimeError('Missing YOUTUBE_API_KEY repository secret.')
    url='https://www.googleapis.com/youtube/v3/'+resource+'?'+urlencode(params)
    # Header rather than query parameter, to avoid exposing credentials in URLs.
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={'X-Goog-Api-Key':key,'Accept':'application/json'}),timeout=20) as r:
                return json.load(r)
        except HTTPError as e:
            if e.code not in (429,500,502,503,504) or attempt==2:
                raise RuntimeError(f'YouTube API {resource}: HTTP {e.code}. Check API activation, restriction and quota.') from None
        except (URLError,TimeoutError,OSError,ValueError):
            if attempt==2: raise RuntimeError(f'YouTube API {resource}: request failed.') from None
        time.sleep(2**attempt)


def valid_id(v): return isinstance(v,str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{11}',v))


def playlist_ids(pid):
    ids=[]; token=None; seen=set()
    while True:
        page=api('playlistItems',part='contentDetails',playlistId=pid,maxResults=50,**({'pageToken':token} if token else {}))
        ids += [i.get('contentDetails',{}).get('videoId') for i in page.get('items',[])]
        token=page.get('nextPageToken')
        if not token: break
        if token in seen: raise RuntimeError('Repeated playlist pagination token.')
        seen.add(token)
    return list(dict.fromkeys(i for i in ids if valid_id(i)))


def video_details(ids):
    ids=list(dict.fromkeys(ids))
    for offset in range(0,len(ids),50):
        yield from api('videos',part='snippet,statistics,status,contentDetails,liveStreamingDetails',id=','.join(ids[offset:offset+50])).get('items',[])


def seconds(value):
    m=re.fullmatch(r'P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?',value or '')
    if not m:return 0
    d,h,mn,s=map(lambda n:int(n or 0),m.groups())
    return d*86400+h*3600+mn*60+s


def eligible(v,channel_id,classified):
    i=v.get('id'); sn=v.get('snippet',{}); st=v.get('status',{}); live=v.get('liveStreamingDetails') or {}
    if not valid_id(i) or sn.get('channelId')!=channel_id or st.get('privacyStatus')!='public' or st.get('embeddable') is not True or 'viewCount' not in v.get('statistics',{}):return False
    if sn.get('liveBroadcastContent') in ('live','upcoming') or (live.get('actualStartTime') and not live.get('actualEndTime')):return False
    if i in KNOWN or classified:return True
    # Conservative official uploads fallback: historical conventional videos can be shorter.
    # Completed broadcasts cannot reliably be distinguished from premieres here.
    if live:return False
    duration=seconds(v.get('contentDetails',{}).get('duration'))
    published=sn.get('publishedAt','')[:10]
    return duration > (60 if published and published<'2024-10-15' else 180)


def retrieve():
    channels=api('channels',part='statistics,contentDetails',forHandle=HANDLE).get('items',[])
    if len(channels)!=1: raise RuntimeError('Channel not found or ambiguous.')
    ch=channels[0]; cid=ch['id']; uploads=ch['contentDetails']['relatedPlaylists']['uploads']; st=ch['statistics']
    # Use documented playlistItems endpoint. Generated UULF playlist identifiers are
    # not guaranteed; fall back to documented uploads playlist if unavailable.
    regular=set()
    if uploads.startswith('UU'):
        try:
            regular=set(playlist_ids('UULF'+uploads[2:]))
            if not KNOWN.issubset(regular): regular=set()
        except RuntimeError: regular=set()
    ids=set(playlist_ids(uploads)) | regular | KNOWN
    records=[]
    for v in video_details(sorted(ids)):
        if eligible(v,cid,v.get('id') in regular):records.append(v)
    records.sort(key=lambda v:(-int(v['statistics']['viewCount']),v['id']))
    if len(records)<3:raise RuntimeError('Fewer than three eligible videos; keeping previous deployment.')
    print('Regular playlist:',bool(regular),'Eligible videos:',len(records),'Ranking:',[v['id'] for v in records[:3]])
    return {'views':int(st['viewCount']),'subs':None if st.get('hiddenSubscriberCount') else int(st['subscriberCount']),'videos':records[:3]}


def compact(n):
    if n<1000:return str(n)
    unit,suffix=(1000000,'M') if n>=1000000 else (1000,'K')
    x=(Decimal(n)/unit).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP)
    if x>=1000 and suffix=='K':x=(Decimal(n)/1000000).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP);suffix='M'
    return format(x,'f').removesuffix('.0')+suffix


def stat(n,en,tr):
    unit,suffix=(1000000,'M') if n>=1000000 else (1000,'K') if n>=1000 else (1,'')
    decimals=1 if suffix else 0
    x=(Decimal(n)/unit).quantize(Decimal('0.1') if decimals else Decimal('1'),rounding=ROUND_DOWN)
    label=f'{x:.{decimals}f}{suffix}'
    return f'<div class="stat-item"><strong class="stat-number" data-count="{x}" data-decimals="{decimals}" data-suffix="{suffix}">+{label}</strong><span><span data-tr="{escape(tr,quote=True)}">{escape(en)}</span></span></div>'


def thumbnail(v):
    for name in ('maxres','standard','high','medium','default'):
        url=v['snippet'].get('thumbnails',{}).get(name,{}).get('url','')
        if isinstance(url,str) and urlsplit(url).scheme=='https' and urlsplit(url).hostname in ('i.ytimg.com','img.youtube.com'):return url
    return f"https://i.ytimg.com/vi/{v['id']}/hqdefault.jpg"


def card(v,rank):
    i=v['id']; title=escape(v['snippet']['title'],quote=True); thumb=escape(thumbnail(v),quote=True); link=f'https://www.youtube.com/watch?v={i}'
    return f'''<article class="video-card"><div class="video-image"><button type="button" class="yt-facade" data-video="{i}" data-title="{title}" aria-label="Play {title}"><img src="{thumb}" data-yt-thumb="{i}" alt="" width="480" height="270" decoding="async"><span class="yt-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 4.5v15L20 12z"/></svg></span></button><noscript><a href="{link}">Watch on YouTube</a></noscript></div><div class="video-text"><span class="rank">{rank:02}</span><div><h3><a href="{link}" target="_blank" rel="noopener noreferrer">{title}</a></h3><p>{compact(int(v['statistics']['viewCount']))} <span data-tr="görüntülenme">views</span></p></div></div></article>'''


def replace_block(html,name,content):
    start=f'<!-- {name}_START -->'; end=f'<!-- {name}_END -->'
    if html.count(start)!=1 or html.count(end)!=1:raise RuntimeError(f'Expected exactly one {name} block.')
    return re.sub(re.escape(start)+r'.*?'+re.escape(end),lambda _:start+content+end,html,count=1,flags=re.S)


def render(html,data,now,base):
    expiry=(now+timedelta(days=29)).isoformat()
    # Independent manual estimates from the December 11, 2026 public profile
    # screenshots; these are never calculated using API responses.
    manual_views = 14538458
    manual_followers = 7753
    def source_line(value, en, tr):
        if value is None:
            return ''
        english = f'YouTube: {value:,} {en}'
        turkish = f'YouTube: {value:,} {tr}'.replace(',', '.')
        return (f'<span data-api-expires="{expiry}" title="YouTube Data API" '
                f'data-tr="{escape(turkish,quote=True)}">{escape(english)}</span>')
    def with_source(markup, line):
        return markup.removesuffix('</div>') + line + '</div>'
    stats = with_source(stat(manual_views, 'Total social media views', 'Toplam sosyal medya görüntülenmeleri'),
                        source_line(data['views'], 'views', 'görüntülenme'))
    stats += with_source(stat(manual_followers, 'Followers & subscribers', 'Takipçi ve abone'),
                         source_line(data['subs'], 'subscribers', 'abone'))
    note = ('<p class="ig-source" data-tr="Toplamlar: 11 Aralık 2026 tarihli manuel tahminler. '
            'YouTube verileri ayrı olarak otomatik güncellenir.">'
            'Totals: manual estimates, Dec 11, 2026. YouTube figures update separately.</p>')
    html = replace_block(html, 'STATS', '<div class="hero-stat stats-duo" '
                         'aria-label="Social media estimates and separate YouTube statistics">' + stats + '</div>' + note)
    html=replace_block(html,'VIDEO_GRID',f'<div class="video-grid" data-api-expires="{expiry}">'+''.join(card(v,i) for i,v in enumerate(data['videos'],1))+'</div>')
    if base:
        html=html.replace('content="assets/share-cover.jpg"',f'content="{escape(base+"assets/share-cover.jpg",quote=True)}"')
        html=html.replace('</head>',f'<link rel="canonical" href="{escape(base,quote=True)}"><meta property="og:url" content="{escape(base,quote=True)}"></head>',1)
    return html


def main():
    data=retrieve() # fail before deployment if API is unavailable, preserving last good site
    base=os.environ.get('SITE_URL','').rstrip('/')
    if base:
        u=urlsplit(base)
        if u.scheme!='https' or not u.hostname or u.query or u.fragment:raise RuntimeError('Invalid SITE_URL')
        base+='/'
    if OUT.exists():shutil.rmtree(OUT)
    OUT.mkdir()
    for f in ('index.html','styles.css','script.js','404.html','privacy.html'):shutil.copy2(ROOT/f,OUT/f)
    shutil.copytree(ROOT/'assets',OUT/'assets');(OUT/'.nojekyll').touch()
    p=OUT/'index.html';p.write_text(render(p.read_text(),data,datetime.now(timezone.utc),base),encoding='utf-8')
    if base:
        p=OUT/'404.html';p.write_text(p.read_text().replace('href="./"',f'href="{escape(base,quote=True)}"'),encoding='utf-8')
    print('Build complete. API data published only in generated site; no credentials copied.')


if __name__=='__main__':
    try:main()
    except (RuntimeError,KeyError,ValueError,TypeError,OSError) as e:
        # Never emit raw exceptions that might contain credential information.
        print('::error::'+(str(e) if isinstance(e,RuntimeError) else 'Invalid API response or local build files.'))
        raise SystemExit(1) from None
