"use strict";
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const size=128, pixels=Buffer.alloc((size*4+1)*size);
for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const dx=(x+0.5-size/2)/(size/2),dy=(y+0.5-size/2)/(size/2),r=Math.hypot(dx,dy);
    const cloud=0.76+0.12*Math.sin(dx*12+Math.sin(dy*9))*Math.cos(dy*11)+
        0.08*Math.sin(dx*23+dy*17)*Math.cos(dy*19-dx*13);
    const alpha=Math.round(255*Math.max(0,1-r*r)**2*Math.max(0,cloud));
    const offset=y*(size*4+1)+1+x*4;
    pixels[offset]=pixels[offset+1]=pixels[offset+2]=230;
    pixels[offset+3]=alpha;
}
function crc32(data) {
    let crc=0xffffffff;
    for(const byte of data) {
        crc^=byte;
        for(let bit=0;bit<8;bit++) crc=(crc>>>1)^(-(crc&1)&0xedb88320);
    }
    return (crc^0xffffffff)>>>0;
}
function chunk(type,data) {
    const name=Buffer.from(type),length=Buffer.alloc(4),checksum=Buffer.alloc(4);
    length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([name,data])));
    return Buffer.concat([length,name,data,checksum]);
}
const header=Buffer.alloc(13);
header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),
    chunk("IDAT",zlib.deflateSync(pixels)),chunk("IEND",Buffer.alloc(0))]);
fs.writeFileSync(path.join(__dirname,"..","src","preheater","PackageSources","MaterialLibs",
    "lovis-preheater","Textures","LoVisHeaterSmoke.png"),png);
