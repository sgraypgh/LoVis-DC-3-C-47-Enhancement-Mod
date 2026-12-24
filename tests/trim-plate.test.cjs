"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {build,models,materialName,bufferName,textureName,lettering,imageUri}=require("../tools/Build-TrimPlate.cjs");
const {inspect}=require("../tools/Build-SperryArtwork.cjs");
const root=path.resolve(__dirname,"..");

function original(directory,name) {
    const folder=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
    const model=JSON.parse(fs.readFileSync(path.join(folder,name+"_interior_LOD00.gltf"),"utf8"));
    const buffers=model.buffers.map(buffer=>fs.readFileSync(path.join(folder,buffer.uri)));
    // Recover the still-present original accessor when testing an already generated model.
    if (model.materials.some(item=>item.name===materialName)) {
        const mesh=model.meshes[model.nodes.find(item=>item.name==="Cylinder2852").mesh];
        const index=model.accessors.findIndex(item=>item.name==="Cylinder2852_indices#0");
        mesh.primitives=[{...mesh.primitives[0],indices:index,
            extras:{ASOBO_primitive:{PrimitiveCount:108,VertexType:"VTX",VertexVersion:2}}}];
        model.materials.pop();model.images.pop();model.textures.pop();
        model.buffers.pop();model.bufferViews.splice(-2);model.accessors.splice(-2);buffers.pop();
    }
    return {model,buffers};
}

function readIndices(model,buffers,index) {
    const a=model.accessors[index], v=model.bufferViews[a.bufferView];
    return Array.from({length:a.count},(_,i)=>
        buffers[v.buffer].readUInt16LE((v.byteOffset||0)+(a.byteOffset||0)+i*2));
}

test("isolates only trim triangles, preserving all knobs, stock materials and native buffers",()=>{
    for (const [directory,name] of models) {
        const {model,buffers}=original(directory,name), before=structuredClone(model);
        const meshIndex=model.nodes.find(item=>item.name==="Cylinder2852").mesh;
        const oldIndices=readIndices(model,buffers,model.meshes[meshIndex].primitives[0].indices);
        const saved=buffers.map(buffer=>Buffer.from(buffer));
        const binary=build(model,buffers);
        const parts=model.meshes[meshIndex].primitives;
        assert.equal(parts[0].extras.ASOBO_primitive.PrimitiveCount,82);
        assert.equal(parts[1].extras.ASOBO_primitive.PrimitiveCount,26);
        assert.equal(model.materials[parts[0].material].name,"PedestalA");
        assert.equal(model.materials[parts[1].material].name,materialName);
        assert.deepEqual(model.materials.slice(0,-1),before.materials);
        assert.deepEqual(model.images.slice(0,-1),before.images);
        assert.deepEqual(model.textures.slice(0,-1),before.textures);
        assert.deepEqual(model.nodes,before.nodes);
        assert.deepEqual(model.animations,before.animations);
        model.meshes.forEach((mesh,index)=>{
            if(index!==meshIndex)assert.deepEqual(mesh,before.meshes[index],directory);
        });
        assert.deepEqual(buffers,saved);
        const triangleKeys=indices=>Array.from({length:indices.length/3},(_,i)=>
            indices.slice(i*3,i*3+3).join(",")).sort();
        const combined=parts.flatMap(part=>readIndices(model,[...buffers,binary],part.indices));
        assert.deepEqual(triangleKeys(combined),triangleKeys(oldIndices));
        assert.equal(model.buffers.at(-1).uri,bufferName);
        assert.deepEqual(model.images.at(-1),{uri:imageUri,extras:"ASOBO_image_converted_meta"});
        const once=structuredClone(model);
        assert.equal(build(model,[...buffers,binary]),null);
        assert.deepEqual(model,once,"Repeated generation must not append geometry");
    }
});

test("refuses unexpected trim geometry before modifying the model",()=>{
    const {model,buffers}=original(...models[0]);
    model.meshes[model.nodes.find(item=>item.name==="Cylinder2852").mesh].primitives[0].mode=5;
    const before=structuredClone(model);
    assert.throws(()=>build(model,buffers));
    assert.deepEqual(model,before);
});

test("generated trim paint contains white glyphs and retains its native mip layout",()=>{
    const bytes=fs.readFileSync(path.join(root,"SimObjects","Airplanes","lovis-dc3","texture",textureName));
    const info=inspect(bytes), base=info.levels[0];
    assert.equal(info.levels.length,13);
    for (const [left,top,right,bottom] of lettering) {
        let white=0;
        for (let y=top;y<bottom;++y) for (let x=left;x<right;++x) {
            const at=base.offset+(y*base.width+x)*8;
            assert.equal(bytes.readUInt16LE(at+6),65535);
            if ([0,2,4].every(c=>bytes.readUInt16LE(at+c)===65535)) ++white;
        }
        assert.ok(white>100,"Missing white glyph or scale marks");
    }
    for (const [x,y] of [[3800,2500],[4050,3900]]) {
        const at=base.offset+(y*base.width+x)*8;
        assert.equal(bytes.readUInt16LE(at),9000,"Plate background needs contrast with white ink");
    }
});

test("generated cockpit models reference the isolated face and never rebind stock PedestalA",()=>{
    for (const [directory,name] of models) {
        const folder=path.join(root,"SimObjects","Airplanes","lovis-dc3",directory);
        const model=JSON.parse(fs.readFileSync(path.join(folder,name+"_interior_LOD00.gltf")));
        const buffers=model.buffers.map(buffer=>fs.readFileSync(path.join(folder,buffer.uri)));
        assert.equal(build(model,buffers),null);
        const stock=model.materials.find(item=>item.name==="PedestalA");
        for (const [index,kind] of [[stock.pbrMetallicRoughness.baseColorTexture.index,"ALB"],
            [stock.pbrMetallicRoughness.metallicRoughnessTexture.index,"COMP"]]) {
            const uri=model.images[model.textures[index].extensions.MSFT_texture_dds.source].uri;
            assert.ok(uri.endsWith("\\PEDESTALA_"+kind+".PNG.DDS"));
        }
    }
});

test("repairs incomplete converted-image metadata without altering geometry or knobs",()=>{
    const {model,buffers}=original(...models[0]);
    const binary=build(model,buffers);
    model.images.at(-1).uri="LOVIS_TRIM_FACE_ALB.PNG.DDS";
    delete model.images.at(-1).extras;
    const before=structuredClone(model);
    assert.equal(build(model,[...buffers,binary]),null);
    assert.deepEqual(model.images.at(-1),{uri:imageUri,extras:"ASOBO_image_converted_meta"});
    before.images[before.images.length-1]=structuredClone(model.images.at(-1));
    assert.deepEqual(model,before);
});
