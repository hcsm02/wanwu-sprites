import sqlite3, datetime, pathlib, contextlib
out=pathlib.Path('backups')
file=out/(datetime.datetime.now().strftime('wanwu-%Y%m%d-%H%M%S')+'.db')
with contextlib.closing(sqlite3.connect('file:database/wanwu_sprites.db?mode=ro',uri=True)) as src, contextlib.closing(sqlite3.connect(file)) as dest:
    src.backup(dest)
    if dest.execute('pragma integrity_check').fetchone()!=('ok',):
        raise RuntimeError('backup integrity failed')
for old in sorted(out.glob('wanwu-????????-??????.db'))[:-14]:
    old.unlink()
