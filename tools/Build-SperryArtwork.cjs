"use strict";
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const lettering = [[134,684,192,719], [128,794,199,829]];
const identifier = Buffer.from([0xab,0x4b,0x54,0x58,0x20,0x32,0x30,0xbb,0x0d,0x0a,0x1a,0x0a]);

function inspect(bytes) {
    assert.ok(bytes.length >= 80 && bytes.subarray(0,12).equals(identifier), "Expected KTX2");
    assert.equal(bytes.readUInt32LE(12), 91, "Expected native RGBA16 UNORM");
    assert.equal(bytes.readUInt32LE(16), 2, "Expected 16-bit components");
    for (const [offset, expected] of [[28,0],[32,0],[36,1],[44,0]])
        assert.equal(bytes.readUInt32LE(offset), expected, "Unsupported KTX2 layout");
    const width = bytes.readUInt32LE(20), height = bytes.readUInt32LE(24), count = bytes.readUInt32LE(40);
    assert.ok(width > 0 && height > 0 && count > 0 && count <= 1 + Math.floor(Math.log2(Math.max(width,height))));
    assert.ok(80 + count * 24 <= bytes.length, "Truncated KTX2 index");
    const levels = [];
    let w = width, h = height;
    for (let i = 0; i < count; ++i) {
        const offset = Number(bytes.readBigUInt64LE(80 + i * 24));
        const length = Number(bytes.readBigUInt64LE(88 + i * 24));
        assert.equal(length, w * h * 8, "Unexpected KTX2 level size");
        assert.equal(bytes.readBigUInt64LE(96 + i * 24), BigInt(length));
        assert.ok(offset >= 80 + count * 24 && offset + length <= bytes.length, "Truncated KTX2 pixels");
        levels.push({offset,length,width:w,height:h});
        w = Math.max(1,w >> 1); h = Math.max(1,h >> 1);
    }
    return {width,height,levels};
}

function repair(bytes, rectangles = lettering, donorOffset = -72) {
    const info = inspect(bytes), result = Buffer.from(bytes);
    const first = info.levels[0];
    for (const [left,top,right,bottom] of rectangles) {
        assert.ok([left,top,right,bottom,donorOffset].every(Number.isInteger));
        assert.ok(left >= 0 && top >= 0 && right <= info.width && bottom <= info.height && right > left && bottom > top);
        assert.ok(left + donorOffset >= 0 && right + donorOffset <= info.width, "Paint donor outside texture");
        assert.ok(left > 0 && right < info.width && left+donorOffset > 0 && right+donorOffset < info.width,
            "Paint repair requires surrounding pixels");
        function border(x,y,channel) {
            let sum = 0;
            for(let dy = -2; dy <= 2; ++dy)
                sum += bytes.readUInt16LE(first.offset +
                    (Math.max(0,Math.min(first.height-1,y+dy))*first.width+x)*8+channel*2);
            return sum/5;
        }
        for (let y = top; y < bottom; ++y) for (let x = left; x < right; ++x) {
            const blend = Math.min(1, (Math.min(x-left,right-1-x,y-top,bottom-1-y) + 1) / 4);
            const target = first.offset + (y * first.width + x) * 8;
            const donor = target + donorOffset * 8;
            for (let channel = 0; channel < 3; ++channel) {
                const original = bytes.readUInt16LE(target + channel * 2);
                const fraction = (x-left+1)/(right-left+1);
                const correction = (1-fraction)*(border(left-1,y,channel)-border(left-1+donorOffset,y,channel)) +
                    fraction*(border(right,y,channel)-border(right+donorOffset,y,channel));
                result.writeUInt16LE(Math.max(0,Math.min(65535,Math.round(original + blend *
                    (bytes.readUInt16LE(donor + channel * 2)+correction-original)))), target + channel * 2);
            }
        }
    }
    // Refilter only texels touched by the repair, keeping every other native value and all alpha.
    let changed = rectangles;
    for (let i = 1; i < info.levels.length; ++i) {
        const previous = info.levels[i-1], current = info.levels[i];
        changed = changed.map(([l,t,r,b]) => [Math.floor(l/2),Math.floor(t/2),Math.ceil(r/2),Math.ceil(b/2)]);
        for (const [left,top,right,bottom] of changed) {
            for (let y = top; y < Math.min(bottom,current.height); ++y) for (let x = left; x < Math.min(right,current.width); ++x) {
                for (let c = 0; c < 3; ++c) {
                    let sum = 0;
                    for (let dy = 0; dy < 2; ++dy) for (let dx = 0; dx < 2; ++dx)
                        sum += result.readUInt16LE(previous.offset +
                            (Math.min(previous.height-1,y*2+dy)*previous.width + Math.min(previous.width-1,x*2+dx))*8 + c*2);
                    result.writeUInt16LE(Math.round(sum/4), current.offset + (y*current.width+x)*8 + c*2);
                }
            }
        }
    }
    return result;
}

function encode(template, pixels, width, height) {
    inspect(template);
    assert.equal(pixels.length, width * height * 8);
    const dfd = template.subarray(template.readUInt32LE(48), template.readUInt32LE(48) + template.readUInt32LE(52));
    const kvd = template.subarray(template.readUInt32LE(56), template.readUInt32LE(56) + template.readUInt32LE(60));
    const levels = [pixels];
    let w = width, h = height;
    while (w > 1 || h > 1) {
        const nextW = Math.max(1,w >> 1), nextH = Math.max(1,h >> 1), next = Buffer.alloc(nextW*nextH*8);
        const previous = levels[levels.length-1];
        for (let y = 0; y < nextH; ++y) for (let x = 0; x < nextW; ++x) for (let c = 0; c < 4; ++c) {
            let sum = 0;
            for (let dy = 0; dy < 2; ++dy) for (let dx = 0; dx < 2; ++dx)
                sum += previous.readUInt16LE((Math.min(h-1,y*2+dy)*w + Math.min(w-1,x*2+dx))*8+c*2);
            next.writeUInt16LE(Math.round(sum/4), (y*nextW+x)*8+c*2);
        }
        levels.push(next); w = nextW; h = nextH;
    }
    const header = Buffer.from(template.subarray(0,80)), index = Buffer.alloc(levels.length*24);
    header.writeUInt32LE(width,20); header.writeUInt32LE(height,24); header.writeUInt32LE(levels.length,40);
    const dfdOffset = 80+index.length, kvdOffset = dfdOffset+dfd.length;
    header.writeUInt32LE(dfdOffset,48); header.writeUInt32LE(dfd.length,52);
    header.writeUInt32LE(kvdOffset,56); header.writeUInt32LE(kvd.length,60);
    header.writeBigUInt64LE(0n,64); header.writeBigUInt64LE(0n,72);
    let offset = Math.ceil((kvdOffset+kvd.length)/8)*8;
    const chunks = [header,index,dfd,kvd,Buffer.alloc(offset-kvdOffset-kvd.length)];
    for (let i = levels.length-1; i >= 0; --i) {
        index.writeBigUInt64LE(BigInt(offset),i*24);
        index.writeBigUInt64LE(BigInt(levels[i].length),i*24+8);
        index.writeBigUInt64LE(BigInt(levels[i].length),i*24+16);
        chunks.push(levels[i]); offset += levels[i].length;
    }
    return Buffer.concat(chunks);
}

function valveFace(template) {
    const size = 512, pixels = Buffer.alloc(size*size*8);
    const digits = [
        ["01110","10001","10011","10101","11001","10001","01110"],
        ["00100","01100","00100","00100","00100","00100","01110"],
        ["01110","10001","00001","00010","00100","01000","11111"],
        ["11110","00001","00001","01110","00001","00001","11110"],
        ["00010","00110","01010","10010","11111","00010","00010"],
        ["11111","10000","10000","11110","00001","00001","11110"],
        ["01110","10000","10000","11110","10001","10001","01110"]
    ];
    function pixel(x,y,bright) {
        if(x < 0 || x >= size || y < 0 || y >= size) return;
        const offset = (y*size+x)*8;
        const grain = ((x*73+y*151+(x*y)%83)%31)-15;
        const values = bright ? [56000,54000,47000] : [6500+grain*8,6700+grain*8,6400+grain*8];
        values.forEach((value,c) => pixels.writeUInt16LE(value,offset+c*2));
        pixels.writeUInt16LE(65535,offset+6);
    }
    for (let y = 0; y < size; ++y) for (let x = 0; x < size; ++x) pixel(x,y,false);
    for (let tick = 0; tick <= 24; ++tick) {
        const angle = (tick/4-3)*50*Math.PI/180, length = tick%4 === 0 ? 27 : 13;
        for (let r = 209-length; r <= 209; ++r) for (let d = -1; d <= 1; ++d)
            pixel(Math.round(256+Math.sin(angle)*r+d*Math.cos(angle)),
                Math.round(256-Math.cos(angle)*r+d*Math.sin(angle)),true);
    }
    for (let value = 0; value <= 6; ++value) {
        const angle = (value-3)*50*Math.PI/180;
        const centerX = Math.round(256+Math.sin(angle)*228), centerY = Math.round(256-Math.cos(angle)*228);
        for(let y = -24; y <= 24; ++y) for(let x = -24; x <= 24; ++x) {
            const col = Math.floor((Math.cos(angle)*x+Math.sin(angle)*y)/4+2.5);
            const row = Math.floor((Math.sin(angle)*x-Math.cos(angle)*y)/4+3.5);
            if(row >= 0 && row < 7 && col >= 0 && col < 5 && digits[value][row][col] === "1")
                pixel(centerX+x,centerY+y,true);
        }
    }
    return encode(template,pixels,size,size);
}

if (require.main === module) {
    assert.equal(process.argv.length,3,"Usage: Build-SperryArtwork.cjs <original-sperry-alb.png.ktx2>");
    const original = fs.readFileSync(process.argv[2]), info = inspect(original);
    assert.equal(info.width,2048); assert.equal(info.height,2048); assert.equal(info.levels.length,12);
    const directory = path.join(__dirname,"..","SimObjects","Airplanes","lovis-dc3","texture");
    for (const [name,bytes] of [["LOVIS_SPERRY_ALB.PNG.KTX2",repair(original)],
        ["LOVIS_SPERRY_VALVE_ALB.PNG.KTX2",valveFace(original)]]) {
        inspect(bytes);
        fs.writeFileSync(path.join(directory,name),bytes);
        fs.writeFileSync(path.join(directory,name+".json"),JSON.stringify({
            Version:2,SourceFileDate:134392786683776027,
            Flags:["FL_BITMAP_COMPRESSION","FL_BITMAP_MIPMAP","FL_BITMAP_QUALITY_HIGH"]
        })+"\n");
    }
    console.log("Built Classic-only Sperry paint repair and integrated valve scale textures; source untouched.");
}
module.exports = {inspect,repair,encode,valveFace,lettering};
