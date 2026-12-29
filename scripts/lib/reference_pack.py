"""Build readable component guides in the archive only. Preserve each source byte."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from base64 import b64encode
import re
import posixpath
import json

ROOT = Path(__file__).resolve().parents[2]
INDEX = 'references/guide-index.json'
TOKEN_INPUTS = {'colors', 'controls', 'dimensions', 'spacing-semantic', 'styles', 'typography'}
ORDER = ('rules.md', 'mapping.json', 'schema.json')


def destination(name, mobile):
    p = Path(name)
    if len(p.parts) == 4 and p.parts[:2] == ('references', 'components') and p.suffix in ('.md', '.json'):
        return p.with_name('guide.md').as_posix()
    if p.parts[:3] == ('references', 'tokens', 'components') and p.name.endswith('.tokens.json'):
        return 'references/components/' + p.name.removesuffix('.tokens.json') + '/guide.md'
    if mobile and p.parent == Path('references/tokens') and p.stem in TOKEN_INPUTS and p.suffix == '.json':
        return 'references/tokens/sources.md'


def plan(root, paths, mobile):
    """Return physical paths to copy, generated payloads and logical source index."""
    root = Path(root)
    paths = list(paths)
    if INDEX in paths:
        index = json.loads((root/INDEX).read_bytes())
        for name in index:
            read_source(root/name)
        return paths, {}, index
    groups = defaultdict(list)
    copy = []
    for name in paths:
        target = destination(name, mobile)
        if target is None:
            copy.append(name)
        elif name == target or target in paths:
            raise ValueError('合并目标已存在 ' + target)
        else:
            groups[target].append(name)
    generated, index = {}, {}
    def rank(name):
        file = Path(name).name
        return (ORDER.index(file) if file in ORDER else 3 if file.endswith('.tokens.json') else 4, file)
    for target, names in sorted(groups.items()):
        title = Path(target).parent.name
        data = bytearray(('# ' + title + '\n\n').encode())
        for name in sorted(names, key=rank):
            raw = (root/name).read_bytes()
            text = raw.decode('utf-8')
            is_json = name.endswith('.json')
            if is_json:
                json.loads(text)
            data.extend(('## ' + name + '\n\n').encode())
            if is_json:
                data.extend(b'````json\n')
            index[name] = [target, len(data), len(raw), sha256(raw).hexdigest()]
            data.extend(raw)
            data.extend(b'\n````\n\n' if is_json else b'\n\n')
        generated[target] = bytes(data)
    generated[INDEX] = (json.dumps(index, ensure_ascii=False, sort_keys=True, indent=2)+'\n').encode()
    return pack_icons(root, copy, generated, mobile), generated, index


def read_source(file):
    """Read either a checkout or an installed guide without writing extracted files."""
    p = Path(file).resolve()
    if p.is_file():
        return p.read_bytes()
    key = p.relative_to(ROOT).as_posix()
    if not (ROOT/INDEX).is_file():
        raise FileNotFoundError(key)
    record = json.loads((ROOT/INDEX).read_bytes()).get(key)
    if not record:
        raise FileNotFoundError(key)
    target, start, size, expected = record
    if target != destination(key, True) or not (ROOT/target).resolve().is_relative_to(ROOT):
        raise ValueError('非法规范索引 ' + key)
    with (ROOT/target).open('rb') as f:
        f.seek(start)
        data = f.read(size)
    if len(data) != size or sha256(data).hexdigest() != expected:
        raise ValueError('规范内容与索引不一致 ' + key)
    return data

# Only the ZIP gets these data files and preview imports. Keep checkout assets intact.

def pack_icons(root, paths, generated, mobile):
    groups = defaultdict(dict)
    keep = []
    # Keep CSS-only assets and the shell's own brand images at their public paths.
    fixed = {'brand/gj-design-mark-v2.png', 'brand/gj-design-wordmark.png',
             'news/thumbnail-placeholder.png', 'keyboard/ios-pinyin.png',
             'overview/hero-blue-background.jpg', 'status-bar-transparent.svg'}
    for name in paths:
        p = Path(name)
        if name.startswith('scripts/tests/') or name in {
                'scripts/ui-acceptance/acceptance.test.cjs', 'scripts/lib/preview-shell.js'}:
            continue
        if (p.parts[:2] == ('assets','images') and p.suffix in {'.svg','.png','.jpg'}
                and name[len('assets/images/'):] not in fixed) or (
                p.suffix == '.svg' and (p.parts[:3] == ('assets','icons','button') or
                name in {'assets/icons/avatar-user.svg','assets/icons/switch-thumb-medium.svg',
                          'assets/icons/switch-thumb-small.svg'})):
            raw = (root/name).read_bytes()
            groups['media'][name] = [sha256(raw).hexdigest(),b64encode(raw).decode('ascii')]
            continue
        if (p.parts[:2] != ('assets','icons') or p.suffix not in {'.svg','.png'}
                or p.parts[2] not in {'general','fileicon','glassicon','business'}):
            keep.append(name)
            continue
        if p.parts[2] == 'glassicon' and len(p.parts) == 4:
            # Source SVGs are already present in icon-content. Root PNGs are obsolete.
            if not (root/p.parent/'png'/(p.stem+'.png')).is_file():
                raise ValueError('缺少高清玻璃图标 '+name)
            continue
        if (root/name).is_symlink() or not (root/name).resolve().is_relative_to(root):
            raise ValueError('图标路径越界 '+name)
        raw = (root/name).read_bytes()
        groups[p.parts[2]][name] = [sha256(raw).hexdigest(),b64encode(raw).decode('ascii')]
    manifest = json.loads((root/'references/icons/glass-manifest.json').read_bytes())
    if {'assets/icons/'+x['png'] for x in manifest['icons']} != set(groups['glassicon']):
        raise ValueError('高清玻璃图标与清单不一致')
    def serial(obj):
        return json.dumps(obj, ensure_ascii=False, separators=(',',':')).encode()
    bundles = {}
    for group, entries in groups.items():
        target = 'assets/icons/packed-'+group+'.js'
        if target in paths:
            raise ValueError('图标包与原文件重名 '+target)
        generated[target] = b'window.GJ_PACKED_ICONS=Object.assign(window.GJ_PACKED_ICONS||{},'+serial(dict(sorted(entries.items())))+b');\n'
        bundles[group] = target

    # Only the installed preview needs a local-file fallback. Browser previews served
    # by the Skill can still request each original path independently.
    baseline = 'scripts/ui-baseline.json'
    base = json.loads((root/baseline).read_bytes())
    if base.pop('checksum') != sha256(serial(base)).hexdigest():
        raise ValueError('随包基线校验失败')
    def track(name, pages):
        base['fingerprints'][name] = sha256(generated[name] if name in generated else (root/name).read_bytes()).hexdigest()
        base['dependencyPages'][name] = sorted(pages)
    dependencies = defaultdict(set)
    # The mobile frame serializes markup before a DOM observer can run. Resolve
    # packed image URLs in that markup before assigning srcdoc in the installed copy.
    if mobile:
        stage = 'preview/phone-stage.js'
        raw = (root/stage).read_bytes()
        hook = b"window.GJPhone.inlineIcons(html || '')"
        if raw.count(hook) != 1 or sha256(raw).hexdigest() != base['fingerprints'][stage]:
            raise ValueError('移动端画框来源已变化，请先检查')
        raw = raw.replace(b'location.protocol', b'new URL(document.baseURI).protocol')
        generated[stage] = raw.replace(hook, b"(window.gjPackedMarkup || (s => s))(" + hook + b")")
        # The shared AI send mask is applied as the frame's guard is removed.
        # Seed it synchronously to avoid a race with the frame load event.
        send = groups['business']['assets/icons/business/ai-chat/icon_send.svg'][1]
        mask = serial({'icon_send.svg': 'url("data:image/svg+xml;base64,'+send+'")'})
        marker = b'GJ_ICON_CONTENT || {}).svg || {}, cache = {}'
        if raw.count(marker) != 1:
            raise ValueError('移动端离线遮罩入口已变化')
        generated[stage] = generated[stage].replace(marker,marker[:-2]+mask)
        keep.remove(stage)
        track(stage, base['dependencyPages'][stage])
    for name in list(keep):
        if not name.startswith('preview/') or not name.endswith('.html'):
            continue
        page = Path(name)
        raw = (root/name).read_bytes()
        hints = raw + b'\n'.join(f.read_bytes() for f in (root/page.parent).glob('*.js') if f.stem == page.parent.name)
        used = {g for g in bundles if (g+'/').encode() in hints}
        if mobile:
            if page.parent.name in {'gridnav','badge','layout','workbench','login','patterns'}:
                used.add('glassicon')
            if page.parent.name in {'file-list','upload'}:
                used.add('fileicon')
            if page.parent.name in {'biz-220','ai-chat'}:
                used.add('business')
        if not used:
            continue
        if name in base['fingerprints'] and base['fingerprints'][name] != sha256(raw).hexdigest():
            raise ValueError('预览来源已变化，请先检查 '+name)
        imports = [bundles[g] for g in sorted(used)] + ['scripts/lib/packed-preview.js']
        tags = ''.join('<script src="'+posixpath.relpath(f,page.parent.as_posix())+'"></script>' for f in imports)
        # Some templates omit both head tags. Insert after the charset declaration.
        anchor = raw.find(b'</head>')
        if anchor < 0:
            meta = raw.lower().find(b'<meta charset')
            if meta < 0:
                raise ValueError('缺少预览 charset '+name)
            anchor = raw.index(b'>',meta)+1
        # Defer only package-owned image paths. The parser would otherwise
        # request nonexistent files before the local preview script can run.
        body = re.sub(rb'(<img\b[^<>]*?\s)src=(?=["\'][^"\'<>]*?assets/icons/(?:glassicon/png|business|fileicon|general)/)',
                      rb'\1data-gj-packed-src=', raw[anchor:], flags=re.I)
        if name == 'preview/gridnav/index.html' and not mobile:
            body = body.replace(b'''src="'+iconUrl(''', b'''data-gj-packed-src="'+iconUrl(''')
        generated[name] = raw[:anchor]+tags.encode()+body
        keep.remove(name)
        if name in base['fingerprints']:
            pages = base['dependencyPages'][name]
            track(name,pages)
            for f in imports:
                dependencies[f].update(pages)
    for group, f in bundles.items():
        for name in groups[group]:
            dependencies[f].update(base['dependencyPages'].get(name,[]))
    for f,pages in dependencies.items():
        track(f,pages)
    pack_pages(root, keep, generated, mobile, serial, base, track)
    keep.remove(baseline)
    generated[baseline] = serial({'checksum':sha256(serial(base)).hexdigest(),**base})+b'\n'
    return keep


def pack_pages(root, keep, generated, mobile, serial, base, track):
    # Keep the preview URL as the identity of each cache dependency. A change
    # inside the container must not invalidate the other pages in it.
    main = 'preview/index.html'
    archive = 'preview/pages.js'
    pages = {}
    for name in sorted(keep + list(generated)):
        if name in (main, 'preview/phone-stage.js', 'preview/figma-import-workbench.html',
                    'preview/figma-key-test.html') or name.startswith('preview/_data/'):
            continue
        if not name.startswith('preview/') or not name.endswith(('.html','.js')):
            continue
        if name in generated:
            raw = generated.pop(name)
        else:
            keep.remove(name)
            raw = (root/name).read_bytes()
        digest = sha256(raw).hexdigest()
        if base['fingerprints'].get(name, digest) != digest:
            raise ValueError('预览文件与基线不一致 '+name)
        pages[name] = [digest,raw.decode('utf-8')]
    generated[archive] = b'window.GJ_PAGES='+serial(pages)+b';\n'
    raw = (root/main).read_bytes()
    if base['fingerprints'].get(main, sha256(raw).hexdigest()) != sha256(raw).hexdigest():
        raise ValueError('预览入口与基线不一致')
    shell = (root/'scripts/lib/preview-shell.js').read_bytes()
    imports = b'<script src="pages.js"></script><script src="../assets/icons/packed-media.js"></script>'
    if mobile:
        imports += b'<script src="../assets/icons/icon-content.js"></script>'
    if not mobile:
        # The desktop catalogue fetches these documents over HTTP. Supply them
        # from the installation as well, for browsers that block file: fetches.
        docs = set()
        for page, (_, html) in pages.items():
            for url in re.findall(r'''fetch\(['"]([^'"?]+\.json)''', html):
                rel = posixpath.normpath(posixpath.join(posixpath.dirname(page),url))
                if rel.startswith(('references/', 'assets/icons/')):
                    docs.add(rel)
        data = {n:json.loads((root/n).read_bytes()) for n in sorted(docs)}
        imports += b'<script>window.GJ_LOCAL_DOCS='+serial(data).replace(b'<',b'\\u003c')+b';</script>'
        raw = raw.replace(b'<base href="/preview/">',b'')
        def icon_url(match):
            svg = data['assets/icons/icon-content.json']['svg'].get(match.group(1))
            return 'url(data:image/svg+xml;base64,'+b64encode(svg.encode()).decode()+')' if svg else match.group()
        pattern = re.compile(r'''url\(['"]?[^)]*?/(icf_[\w.-]+\.svg)['"]?\)''')
        raw = pattern.sub(icon_url,raw.decode()).encode()
        css = (root/'assets/styles/gj-b2b-components.css').read_text()
        rules = []
        for selector, body in re.findall(r'([^{}]+)\{([^{}]*)\}',re.sub(r'/\*.*?\*/','',css,flags=re.S)):
            declarations = [d for d in body.split(';') if pattern.search(d)]
            if declarations:
                rules.append(selector.strip()+'{'+';'.join(declarations)+'}')
        imports += b'<script>window.GJ_MASK_RULES='+serial(''.join(rules))+b';</script>'
        arrow = (root/'assets/icons/iconfont/icf_Arrow_down-sm.svg').read_bytes()
        raw = raw.replace(b'../assets/icons/iconfont/icf_Arrow_down-sm.svg',b'data:image/svg+xml;base64,'+b64encode(arrow))
    raw = raw.replace(b'</head>',imports+b'<script>'+shell+b'</script></head>',1)
    if raw.count(b'frame.src=effectiveUrl') != 1:
        raise ValueError('预览入口已变化')
    raw = raw.replace(b"frame.getAttribute('src')!==effectiveUrl",b'frame.dataset.page!==effectiveUrl')
    generated[main] = raw.replace(b'frame.src=effectiveUrl',b'gjOpenPage(frame,effectiveUrl)')
    keep.remove(main)
    if main in base['fingerprints']:
        track(main,base['dependencyPages'][main])
