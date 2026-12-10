"""Unpack the NIOSH BG 4 Benching Trainer installer without running it.

    python bench_pipeline/extract_niosh_bg4.py <Setup.exe> <output folder>

Setup.exe comes from the NIOSH download (DHHS (NIOSH) Publication No. 2015-189):
ftp.cdc.gov/pub/niosh/mining/UserFiles/works/products/software/BG4/BG4_Benching_Trainerv1.0.5.zip

It is an InstallShield installer. The data appended to it is a list of plain files
(data1.hdr, data1.cab, data2.cab, ...); the program itself sits in the InstallShield
cabinets, where each file is deflate-compressed in chunks with a 2-byte length in front.
This writes the installed program tree (BG4.exe, BG4_Data/...) to <output folder>/app,
ready for build_bg4_models.py.
"""
import os
import struct
import sys
import zlib


def unpack_setup(path, out):
    """Copy out the files InstallShield appended to Setup.exe; they are stored as-is."""
    with open(path, 'rb') as f:
        m = f.read()
    pe = struct.unpack_from('<I', m, 0x3c)[0]
    nsec = struct.unpack_from('<H', m, pe + 6)[0]
    optsz = struct.unpack_from('<H', m, pe + 20)[0]
    pos = 0
    for i in range(nsec):   # the appended data starts where the last PE section ends
        o = pe + 24 + optsz + i * 40
        rawsz, rawptr = struct.unpack_from('<II', m, o + 16)
        pos = max(pos, rawptr + rawsz)
    count = struct.unpack_from('<I', m, pos)[0]
    pos += 4

    def wstr():
        nonlocal pos
        e = pos
        while m[e:e + 2] != bytes(2):
            e += 2
        s = m[pos:e].decode('utf-16-le')
        pos = e + 2
        return s
    os.makedirs(out, exist_ok=True)
    for _ in range(count):
        name, _rel, _ver, size = wstr(), wstr(), wstr(), int(wstr())
        with open(os.path.join(out, name), 'wb') as fh:
            fh.write(m[pos:pos + size])
        pos += size


class Cabinet:
    """Reads an InstallShield (v6 and later) cabinet set: data1.hdr plus data1.cab, data2.cab, ..."""

    def __init__(self, folder):
        self.folder = folder
        with open(os.path.join(folder, 'data1.hdr'), 'rb') as f:
            self.h = h = f.read()
        sig, _ver, _vol, cdo, _cds = struct.unpack_from('<5I', h, 0)
        if sig != 0x28635349:   # 'ISc('
            raise SystemExit('not an InstallShield cabinet header')
        fto, = struct.unpack_from('<I', h, cdo + 0x0c)
        dircount, = struct.unpack_from('<I', h, cdo + 0x1c)
        filecount, fto2 = struct.unpack_from('<II', h, cdo + 0x28)
        base = cdo + fto
        dirs = [self.wstr(base + struct.unpack_from('<I', h, base + 4 * i)[0]) for i in range(dircount)]
        self.files = []
        for i in range(filecount):
            p = base + fto2 + i * 0x57
            flags, size, csize, offset = struct.unpack_from('<HQQQ', h, p)
            name_off, dir_ix = struct.unpack_from('<IH', h, p + 58)
            volume, = struct.unpack_from('<H', h, p + 85)
            if flags & 8 or not name_off:   # invalid / unused entry
                continue
            self.files.append({'name': self.wstr(base + name_off), 'dir': dirs[dir_ix] if dir_ix < len(dirs) else '',
                               'flags': flags, 'size': size, 'csize': csize, 'offset': offset, 'volume': volume})

    def wstr(self, o):
        e = o
        while self.h[e:e + 2] != bytes(2):
            e += 2
        return self.h[o:e].decode('utf-16-le')

    def cab(self, v):
        return os.path.join(self.folder, f'data{v}.cab')

    def first_file_offset(self, v):
        with open(self.cab(v), 'rb') as f:
            f.seek(20 + 16)
            return struct.unpack('<I', f.read(4))[0]

    def read(self, fd):
        v, need, off, raw = fd['volume'], fd['csize'], fd['offset'], b''
        while need > 0:   # a file may run on into the next cabinet
            size = os.path.getsize(self.cab(v))
            with open(self.cab(v), 'rb') as f:
                f.seek(off)
                chunk = f.read(min(need, size - off))
            raw += chunk
            need -= len(chunk)
            if need > 0:
                v += 1
                off = self.first_file_offset(v)
        if fd['flags'] & 2:
            raise SystemExit(f"{fd['name']} is obfuscated; this reader does not handle that")
        if not fd['flags'] & 4:   # stored uncompressed
            return raw
        out, p = bytearray(), 0
        while p < len(raw) and len(out) < fd['size']:
            n, = struct.unpack_from('<H', raw, p)
            out += zlib.decompressobj(-15).decompress(raw[p + 2:p + 2 + n])
            p += 2 + n
        return bytes(out)


def main():
    setup, out = sys.argv[1], sys.argv[2]
    raw = os.path.join(out, 'raw')
    unpack_setup(setup, raw)
    cab = Cabinet(raw)
    for fd in cab.files:
        dest = os.path.join(out, 'app', fd['dir'].replace('\\', os.sep).strip(os.sep), fd['name'])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        data = cab.read(fd)
        if len(data) != fd['size']:
            raise SystemExit(f"{fd['name']}: got {len(data)} bytes, expected {fd['size']}")
        with open(dest, 'wb') as fh:
            fh.write(data)
    print('extracted', len(cab.files), 'files to', os.path.join(out, 'app'))


if __name__ == '__main__':
    main()
