"""Build a complete Pages snapshot in staging. Abort publication on source errors."""
import json
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse
import requests
import re
from bs4 import BeautifulSoup, NavigableString, Comment
from PIL import Image, ImageOps
import cv2
import numpy as np

root = Path('web')
dest = root / 'data'
dest.mkdir(exist_ok=True)
face_detector = cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml')
def portrait(url, path):
    from urllib.parse import urljoin

    url = urljoin("https://docs.google.com", url)
    parsed = urlparse(url)
    host = parsed.hostname or ""

    is_docs_image = (
        host == "docs.google.com"
        and parsed.path.startswith("/docs-images-rt/")
    )
    is_google_image = host.endswith(".googleusercontent.com")

    if parsed.scheme != "https" or not (is_docs_image or is_google_image):
        raise ValueError(f"Unexpected image host: {host}")

    response = requests.get(url, timeout=30)
    response.raise_for_status()
    photo = ImageOps.exif_transpose(Image.open(BytesIO(response.content))).convert('RGB')
    photo.thumbnail((1100,1100))
    gray = cv2.cvtColor(np.asarray(photo), cv2.COLOR_RGB2GRAY)
    faces = face_detector.detectMultiScale(gray, 1.12, 5)
    if len(faces):
        x,y,w,h = map(int,max(faces,key=lambda f:int(f[2])*int(f[3])))
        side = min(min(photo.size), int(max(w,h)*1.85))
        left = max(0,min(photo.width-side,int(x+w/2-side/2)))
        top = max(0,min(photo.height-side,int(y+h/2-side*.46)))
        photo = photo.crop((left,top,left+side,top+side))
    ImageOps.fit(photo,(200,200),centering=(.5,.32)).save(path,'WEBP',quality=87)

def topic_runs(cell):
    runs = []

    def append(text, bold):
        if text:
            if runs and runs[-1]['bold'] == bold:
                runs[-1]['text'] += text
            else:
                runs.append(dict(text=text, bold=bold))

    def visit(el, bold=False):
        if isinstance(el, Comment):
            return
        if isinstance(el, NavigableString):
            append(str(el).replace('\xa0', ' '), bold)
            return
        if el.name in ('b', 'strong'):
            bold = True
        weight = re.search(r'(?:^|;)\s*font-weight\s*:\s*(bold|normal|[0-9]+)\b', el.get('style', ''), re.I)
        if weight:
            value = weight.group(1).lower()
            bold = value == 'bold' or (value.isdigit() and int(value) >= 600)
        if el.name in ('p', 'br'):
            append('\n', False)
        for child in el.children:
            visit(child, bold)

    visit(cell)
    while runs:
        runs[0]['text'] = runs[0]['text'].lstrip()
        if runs[0]['text']:
            break
        runs.pop(0)
    while runs:
        runs[-1]['text'] = runs[-1]['text'].rstrip()
        if runs[-1]['text']:
            break
        runs.pop()
    return runs


for day, doc in json.loads(Path('sync/sources.json').read_text()).items():
    response = requests.get(f'https://docs.google.com/document/d/{doc}/mobilebasic',timeout=30)
    response.raise_for_status()
    soup = BeautifulSoup(response.content,'html.parser',from_encoding='utf-8')
    records = []
    matched = False
    for table in soup.select('table'):
        cols = None
        for tr in table.select('tr'):
            cells = tr.find_all(['td','th'],recursive=False)
            values = [c.get_text('\n',strip=True).replace('\xa0',' ') for c in cells]
            headers = [''.join(v.split()) for v in values]
            labels = ['ผู้อภิปราย','พรรค','เวลา','ประเด็น']
            if all(label in headers for label in labels):
                cols = [headers.index(label) for label in labels]
                matched = True
                continue
            if cols is None or len(values)<=max(cols): continue
            img = cells[cols[0]].find('img',src=True)
            if not any(values) and not img: continue
            row = dict(zip(['name','party','time','topic'],[values[i] for i in cols]))
            row['topicRuns'] = topic_runs(cells[cols[3]])
            row['topic'] = ''.join(run['text'] for run in row['topicRuns'])
            row['image'] = ''
            if img:
                name = f'{day}-{len(records)}.webp'
                portrait(img['src'],dest/name)
                row['image'] = 'data/'+name
            records.append(row)
    if not matched: raise ValueError('Missing table for day '+day)
    (dest/(day+'.json')).write_text(json.dumps(dict(rows=records,updated=datetime.now(timezone.utc).isoformat()),ensure_ascii=False))
