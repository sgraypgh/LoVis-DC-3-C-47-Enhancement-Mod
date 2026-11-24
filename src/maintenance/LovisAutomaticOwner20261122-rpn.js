(function(root) {
    "use strict";
    var binary={
        "+":function(a,b){return a+b;},"-":function(a,b){return a-b;},
        "*":function(a,b){return a*b;},"/":function(a,b){return a/b;},
        "%":function(a,b){return a%b;},min:Math.min,max:Math.max,
        ">":function(a,b){return +(a>b);},"<":function(a,b){return +(a<b);},
        ">=":function(a,b){return +(a>=b);},"<=":function(a,b){return +(a<=b);},
        "==":function(a,b){return +(a===b);},"!=":function(a,b){return +(a!==b);},
        "|":function(a,b){return a|b;},
        and:function(a,b){return +!!(a&&b);},or:function(a,b){return +!!(a||b);},
        "&&":function(a,b){return +!!(a&&b);},"||":function(a,b){return +!!(a||b);}
    };
    var unary={"!":function(a){return +!a;},"++":function(a){return a+1;},
        "--":function(a){return a-1;},abs:Math.abs,int:Math.trunc,
        "/-/":function(a){return -a;},sin:Math.sin,cos:Math.cos};
    function execute(program,owner) {
        var stack=[],registers=[];
        for(var i=0;i<16;++i)registers.push(0);
        function pop() {
            if(!stack.length)throw new Error("owner_rpn_stack_underflow");
            return stack.pop();
        }
        function run(sequence) {
            sequence.forEach(function(token) {
                if(typeof token==="object"){run(pop()!==0?token.yes:token.no);return;}
                if(token.charAt(0)==="(") {
                    var parts=token.slice(1,-1).split(","),name=parts[0].trim();
                    var unit=parts.length>1?parts[1].trim():"number";
                    if(name.charAt(0)===">")owner.set(name.slice(1),unit,pop());
                    else stack.push(owner.get(name,unit));
                } else if(token==="p")pop();
                else if(/^sp?\d+$/.test(token)) {
                    var index=Number(token.replace(/^sp?/,""));
                    if(index>=16||!stack.length)throw new Error("owner_rpn_register_error");
                    registers[index]=token.slice(0,2)==="sp"?pop():stack[stack.length-1];
                } else if(/^l\d+$/.test(token)) {
                    var register=Number(token.slice(1));
                    if(register>=16)throw new Error("owner_rpn_register_error");
                    stack.push(registers[register]);
                } else if(Object.prototype.hasOwnProperty.call(binary,token)) {
                    var b=pop(),a=pop();stack.push(binary[token](a,b));
                } else if(Object.prototype.hasOwnProperty.call(unary,token))stack.push(unary[token](pop()));
                else {
                    var number=Number(token);
                    if(!Number.isFinite(number))throw new Error("owner_rpn_invalid_token");
                    stack.push(number);
                }
            });
        }
        run(program);
    }
    function Scheduler(programs) {
        this.programs=programs;this.counts=programs.map(function(){return 0;});this.lastTime=null;
        this.clock=0;this.compensation=0;
    }
    Scheduler.prototype.tick=function(owner,dt) {
        if(!Number.isFinite(dt)||dt<=0||dt>2)throw new Error("invalid_scheduler_delta");
        var end=owner.check(),start=this.lastTime===null?end:this.lastTime,events=[];
        // Compensated accumulation and integer ticks prevent floating-point boundary skips.
        var added=dt-this.compensation,total=this.clock+added;
        this.compensation=(total-this.clock)-added;
        this.programs.forEach(function(program,i) {
            var scaled=total*program.frequency;
            var count=Math.floor(scaled+8*Number.EPSILON*Math.max(1,scaled));
            if(!Number.isSafeInteger(count)||count<this.counts[i])throw new Error("invalid_scheduler_count");
            for(var tick=this.counts[i]+1;tick<=count;++tick)
                events.push({at:Math.max(0,Math.min(dt,tick/program.frequency-this.clock)),
                    index:i,code:program.code});
            this.counts[i]=count;
        },this);
        events.sort(function(a,b){return a.at-b.at||a.index-b.index;});
        events.forEach(function(event) {
            var time=start+(end-start)*event.at/dt;
            execute(event.code,{
                get:function(name,unit){return name==="E:SIMULATION TIME"?time:owner.get(name,unit);},
                set:function(name,unit,value){return owner.set(name,unit,value);}
            });
        });
        this.lastTime=end;this.clock=total;
    };
    var api={execute:execute,Scheduler:Scheduler};
    if(typeof module!=="undefined"&&module.exports)module.exports=api;
    else root.LovisAutomaticOwnerRpn20261122=api;
})(typeof window!=="undefined"?window:globalThis);
