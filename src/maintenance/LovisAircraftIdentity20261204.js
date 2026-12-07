(function(root) {
    "use strict";
    function resolve(metadata,title) {
        if(!metadata||!Array.isArray(metadata.mappings)||typeof title!=="string")return null;
        var existing=metadata.mappings.find(function(entry){return entry.title===title;});
        if(existing)return existing;
        var friendly=/^LoVis (DC-3|C-47) - .+ - (Classic|Retrofit)$/.exec(title);
        if(friendly)return {title:title,airframe:friendly[1],variant:friendly[2]};
        var match=/^LOVIS_IMPORT_V1_(DC3|C47)_(CLASSIC|RETROFIT)_([0-9a-f]{64})$/.exec(title);
        if(!match)return null;
        return {title:title,airframe:match[1]==="DC3"?"DC-3":"C-47",
            variant:match[2]==="CLASSIC"?"Classic":"Retrofit"};
    }
    root.LovisAircraftIdentity20261204={resolve:resolve};
})(window);
