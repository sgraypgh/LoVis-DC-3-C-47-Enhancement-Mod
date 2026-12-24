"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {models} = require("./Build-WindowTravel.cjs");
const {inspect} = require("./Build-SperryArtwork.cjs");
const materialName = "Lovis_TrimPlate";
const bufferName = "LovisTrimPlate.bin";
const textureName = "LOVIS_TRIM_FACE_ALB.PNG.KTX2";
const imageUri = "BUILD\\PACKAGESOURCES\\SIMOBJECTS\\AIRPLANES\\DOUGLAS-DC3\\TEXTURE\\LOVIS_TRIM_FACE_ALB.PNG.DDS";
const lettering = [
    [3918,2539,4012,2601], [3817,2637,3858,2973],
    [3878,2637,3939,2699], [3949,2628,3967,2657],
    [3890,2829,3927,2891], [3937,2820,3956,2849],
    [3817,2991,3860,3053], [3885,3002,3931,3064], [3942,2993,3960,3022],
    [3817,3107,3861,3169], [3889,3182,3928,3244], [3938,3173,3956,3202],
    [3818,3224,3860,3286], [3819,3341,3858,3403],
    [3885,3349,3931,3411], [3942,3340,3960,3369],
    [3820,3416,3858,3756], [3890,3517,3927,3579], [3937,3508,3956,3537],
    [3878,3685,3939,3747], [3949,3676,3967,3705], [3914,3786,4007,3848],
    [3955,2687,4066,3732]
];

function artwork(source) {
    const info = inspect(source);
    assert.equal(info.width,4096);
    assert.equal(info.height,4096);
    assert.equal(info.levels.length,13);
    const result = Buffer.from(source), base = info.levels[0];
    const alreadyWhite=lettering.every(([left,top,right,bottom])=>{
        let white=0;
        for (let y=top;y<bottom;++y) for (let x=left;x<right;++x) {
            const at=base.offset+(y*base.width+x)*8;
            if (source.readUInt16LE(at)<50032) return false;
            if ([0,2,4].every(c=>source.readUInt16LE(at+c)===65535)) ++white;
        }
        return white>100;
    });
    let changed = new Set();
    // The isolated plate needs contrast; the supplied atlas has a pale metal background.
    for (let y=2370;y<4090;++y) for (let x=3780;x<4070;++x) {
        const pixel=y*base.width+x, at=base.offset+pixel*8;
        for (const c of [0,2,4]) result.writeUInt16LE(9000,at+c);
        changed.add(pixel);
    }
    for (const [left,top,right,bottom] of lettering) {
        let painted = 0;
        for (let y=top;y<bottom;++y) for (let x=left;x<right;++x) {
            const pixel=y*base.width+x, at=base.offset+pixel*8;
            const red=source.readUInt16LE(at);
            const coverage=Math.max(0,Math.min(1,alreadyWhite ?
                (red-50032)/(65535-50032) : (50032-red)/(50032-33825)));
            if (!coverage) continue;
            assert.equal(source.readUInt16LE(at+6),65535,"Unexpected transparent trim ink");
            for (const c of [0,2,4]) {
                const value=result.readUInt16LE(at+c);
                result.writeUInt16LE(Math.round(value+(65535-value)*coverage),at+c);
            }
            changed.add(pixel);
            ++painted;
        }
        assert.ok(painted>100,"Expected trim artwork was not found");
    }
    // Carry only the paint delta into native mip levels.
    for (let i=1;i<info.levels.length;++i) {
        const previous=info.levels[i-1], current=info.levels[i], parents=new Set();
        for (const pixel of changed)
            parents.add(Math.floor(Math.floor(pixel/previous.width)/2)*current.width+
                Math.floor((pixel%previous.width)/2));
        for (const pixel of parents) {
            const x=pixel%current.width, y=Math.floor(pixel/current.width);
            for (const c of [0,2,4]) {
                let delta=0;
                for (let dy=0;dy<2;++dy) for (let dx=0;dx<2;++dx) {
                    const at=previous.offset+((y*2+dy)*previous.width+x*2+dx)*8+c;
                    delta+=result.readUInt16LE(at)-source.readUInt16LE(at);
                }
                const at=current.offset+pixel*8+c;
                result.writeUInt16LE(Math.max(0,Math.min(65535,
                    Math.round(source.readUInt16LE(at)+delta/4))),at);
            }
        }
        changed=parents;
    }
    return result;
}

function half(value) {
    const sign=value&32768 ? -1 : 1, exponent=value>>10&31, fraction=value&1023;
    assert.notEqual(exponent,31,"Non-finite optimized UV");
    return sign*(exponent ? 2**(exponent-15)*(1+fraction/1024) : 2**-14*fraction/1024);
}

function build(model, buffers) {
    const node=model.nodes.find(item=>item.name==="Cylinder2852");
    assert.ok(node,"Missing trim face mesh");
    const mesh=model.meshes[node.mesh];
    const existing=model.materials.findIndex(item=>item.name===materialName);
    if (existing>=0) {
        assert.equal(mesh.primitives.length,2,"Unexpected isolated trim primitives");
        assert.equal(mesh.primitives[1].material,existing);
        assert.equal(model.buffers.filter(item=>item.uri===bufferName).length,1);
        const texture=model.materials[existing].pbrMetallicRoughness.baseColorTexture.index;
        const image=model.images[model.textures[texture].extensions.MSFT_texture_dds.source];
        assert.ok(image.uri.endsWith("LOVIS_TRIM_FACE_ALB.PNG.DDS"));
        image.uri=imageUri;
        image.extras="ASOBO_image_converted_meta";
        return null;
    }
    assert.equal(mesh.primitives.length,1,"Unexpected trim primitive layout");
    assert.equal(model.nodes.filter(item=>item.mesh===node.mesh).length,1,"Shared trim mesh");
    const primitive=mesh.primitives[0];
    assert.equal(primitive.mode,4);
    const stock=model.materials[primitive.material];
    assert.equal(stock.name,"PedestalA");
    const indices=model.accessors[primitive.indices], view=model.bufferViews[indices.bufferView];
    assert.equal(indices.componentType,5123);
    assert.equal(indices.type,"SCALAR");
    assert.equal(indices.count,324);
    const uv=model.accessors[primitive.attributes.TEXCOORD_0], uvView=model.bufferViews[uv.bufferView];
    assert.equal(uv.componentType,5122);
    assert.equal(uv.type,"VEC2");
    assert.equal(uv.count,120);
    const original=buffers[view.buffer], vertices=buffers[uvView.buffer];
    assert.ok(original && vertices,"Missing native mesh buffers");
    const selected=[], remaining=[];
    for (let i=0;i<indices.count;i+=3) {
        const triangle=[], flags=[];
        for (let k=0;k<3;++k) {
            const at=(view.byteOffset||0)+(indices.byteOffset||0)+(i+k)*2;
            const index=original.readUInt16LE(at);
            assert.ok(index<uv.count,"Invalid trim vertex index");
            const offset=(uvView.byteOffset||0)+(uv.byteOffset||0)+index*(uvView.byteStride||4);
            const u=half(vertices.readUInt16LE(offset)), v=half(vertices.readUInt16LE(offset+2));
            triangle.push(index);
            // This atlas island includes the rounded ends, not neighboring pedestal parts.
            flags.push(u>=0.923 && u<=0.993 && v>=0.579 && v<=1);
        }
        assert.ok(flags.every(Boolean)||flags.every(flag=>!flag),"Triangle crosses trim atlas boundary");
        (flags[0] ? selected : remaining).push(...triangle);
    }
    assert.equal(selected.length,78,"Expected 26 trim-face triangles");
    assert.equal(remaining.length,246,"Expected 82 original pedestal triangles");
    const binary=Buffer.alloc((remaining.length+selected.length)*2);
    [...remaining,...selected].forEach((value,index)=>binary.writeUInt16LE(value,index*2));
    const buffer=model.buffers.length;
    model.buffers.push({uri:bufferName,byteLength:binary.length});
    function accessor(values,offset,name) {
        const bufferView=model.bufferViews.length;
        model.bufferViews.push({buffer,byteOffset:offset,byteLength:values.length*2,target:34963});
        const index=model.accessors.length;
        model.accessors.push({bufferView,componentType:5123,count:values.length,type:"SCALAR",name});
        return index;
    }
    const image=model.images.length;
    model.images.push({uri:imageUri,extras:"ASOBO_image_converted_meta"});
    const texture=model.textures.length;
    model.textures.push({extensions:{MSFT_texture_dds:{source:image}}});
    const material=model.materials.length;
    model.materials.push({
        name:materialName,
        ...(stock.normalTexture ? {normalTexture:structuredClone(stock.normalTexture)} : {}),
        pbrMetallicRoughness:{
            baseColorTexture:{index:texture},
            metallicFactor:0,
            roughnessFactor:0.8
        }
    });
    function part(values,offset,name,material) {
        const result=structuredClone(primitive);
        result.indices=accessor(values,offset,name);
        result.material=material;
        result.extras.ASOBO_primitive.PrimitiveCount=values.length/3;
        return result;
    }
    mesh.primitives=[
        part(remaining,0,"LovisTrimPlate_original_indices",primitive.material),
        part(selected,remaining.length*2,"LovisTrimPlate_face_indices",material)
    ];
    return binary;
}

function write(root) {
    const aircraft=path.join(root,"SimObjects","Airplanes","lovis-dc3");
    assert.ok(fs.existsSync(path.join(aircraft,"texture",textureName)),"Generate trim artwork before binding");
    const updates=models.map(([directory,name])=>{
        const folder=path.join(aircraft,directory), file=path.join(folder,name+"_interior_LOD00.gltf");
        const source=fs.readFileSync(file,"utf8"), model=JSON.parse(source);
        const binary=build(model,model.buffers.map(buffer=>fs.readFileSync(path.join(folder,buffer.uri))));
        return {folder,file,source,model,binary};
    });
    for (const {folder,file,source,model,binary} of updates) {
        if(binary) fs.writeFileSync(path.join(folder,bufferName),binary);
        const updated=JSON.stringify(model);
        if(updated!==source) fs.writeFileSync(file,updated);
    }
}

if (require.main===module) {
    const root=path.resolve(__dirname,"..");
    if (process.argv[2]) {
        const destination=path.join(root,"SimObjects","Airplanes","lovis-dc3","texture",textureName);
        assert.notEqual(fs.realpathSync(process.argv[2]),destination,"Keep supplied artwork untouched");
        fs.writeFileSync(destination,artwork(fs.readFileSync(process.argv[2])));
        fs.writeFileSync(destination+".json",JSON.stringify({Version:2,
            SourceFileDate:Number(fs.statSync(process.argv[2]).mtimeMs*10000+116444736000000000),
            Flags:["FL_BITMAP_COMPRESSION","FL_BITMAP_MIPMAP","FL_BITMAP_QUALITY_HIGH"]})+"\n");
    }
    write(root);
}
module.exports={artwork,build,write,models,lettering,materialName,bufferName,textureName,imageUri};
