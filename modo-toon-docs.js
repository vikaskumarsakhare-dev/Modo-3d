/* =====================================================================
   Modo 3D  -  TOON DOCS   (file 4 of 4: modo-toon-docs.js)
   ---------------------------------------------------------------------
   Adds the description of all the new toon features to the "Copy rules"
   text of the app (variable RULES), so the AI that writes your code knows
   them. Nothing else is changed. If you do not want this, delete this file
   and its name in the loader list in index.html.
   ===================================================================== */
(function () {
  if (typeof RULES !== 'string') return;
  var DOC = [
    'TOON / CARTOON KIT (extra functions; use them when the video should look like a 2D-style cartoon with ink outlines):',
    '- kit.toonLook({outline:true, shade:true, steps:3, width:0.0042, color:0x140c08}): call ONCE at the top. The whole scene becomes cartoon: stepped toon shading + black ink outline on every object. width = fraction of screen height (0.0042 is about 5px on a 1280px video). Also kit.toonMat(color) for a toon material and kit.outline(obj,{width,color}) for one object.',
    '- app.fps default is now 30. Vertical 9:16 video size is available.',
    '- kit.toon({height:1.7, skin, coat, shirt, pants, shoes, hair, hairStyle:"bald"|"side"|"short"|"long"|"bun"|"curly", cap:colorOrFalse, glasses:true|"dark"|"square", glassesColor, bow:color, tie:color, moustache:true, beard:true, blush:true, female:true, dress:color, head:1.0 (head size), seed:n}) builds a big-headed cartoon person (returns a Group, add with scene.add). Example old man: kit.toon({skin:0xf6d2ae, coat:0x8a5a32, shirt:0xb3342b, hair:0xe9e6e0, hairStyle:"side", cap:0x5b3a22, glasses:true, bow:0x1c1c22}).',
    '- Same acting calls as for kit.person work for kit.toon people, call them in this order every frame: kit.pose(p,name,t,speed) -> kit.emote(p,face,amount) -> kit.look(p,x,y,z,amount) -> kit.speak(p,t,amount) -> kit.life(p,t,seed). kit.blend(p,a,b,k,t,speed) mixes two poses.',
    '- Toon poses: idle walk run sweep shock pinCoat point wave salute cheer think write lean sit crouch bow hold carry holdUp read show handsUp aim. Toon faces: happy laugh sad angry shock worry smirk think sleepy.',
    '- kit.toonSpeed(p,"walk"|"run",speed) = ground speed (units/second) so feet do not slide; move p.position yourself.',
    '- Squash & stretch: kit.toonSquash(p,t,{t0,amount:0.25}) boing after a surprise; kit.toonHop(p,t,{t0,dur:0.8,h:0.5}) jump with stretch and landing squash. Call after kit.pose in the same frame.',
    '- kit.toonHold(p,"L"|"R",obj,{pos:[x,y,z],rot:[x,y,z]}) puts a prop into a hand (broom, paper, newspaper). kit.toonPin(p,true) shows a safety pin, kit.toonTear(p,true) a torn patch on the coat. kit.toonFace(p,{open:0.6,gx:0.5,gy:0}) sets face numbers directly.',
    '- Props with readable text: kit.sign({text or lines:["A","B"], w,h, bg, fg, border, frame, post:true}); kit.paper({kind:"newspaper"|"certificate"|"check"|"note", title, year, headline, sub, amount, company, w,h}); kit.paperStack({w,h}) and kit.paperStackAt(stack,t,{t0,t1,from,to}) makes the pile grow.',
    '- Particles: kit.leaves({count,area:[w,h,d],colors,size,wind:[x,z]}) falling autumn leaves around the camera; kit.leafCarpet({count,area:[w,d],y}) leaves on the ground; kit.coins({at:[x,y,z],t0,t1,count,size,life}) gold coins popping out.',
    '- Autumn town set: kit.autumnTree({h,leaf:[colors],blobs}) (works with kit.sway); kit.facade({style:"clapboard"|"brick"|"stone", w,h,d,floors,color,roof:"gable"|"flat"|"none",windows,door,awning:color,sign:{text},porch:true,shopWindow:true}) a building front facing +z; kit.porch({w,d}); kit.church(); kit.street({length,walk,road}); kit.retroCar({color}) (kit.drive works); kit.prop(kind) with kind = broom desk chair bookshelf globe jar bench mailbox gaspump lamp flagpole meter hydrant crate barrel.',
    '- Captions (one word at a time, bold, thick black outline, pop-in, Hindi works): kit.toonCaptions([{t0,t1,text},{t0,t1,text,words:[[t0,t1,"word"],...]}],{mode:"word"|"pair"|"line", y:0.7, size:0.085, color:"#ffffff", active:"#ffe14a"}). Use the words:[...] form to match the voice exactly.',
    '- Shot transitions: in kit.shots / kit.cam.* add blend:0.5 (seconds) to melt from the previous shot into this one, and trans:"dissolve"|"wipe"|"zoom"|"flash". Example: kit.cam.push(p,{t0:5,t1:9,blend:0.5}).',
    '- Do NOT also create your own outline meshes; kit.toonLook already does it. Do not call kit.toonLook twice.',
    ''
  ].join('\n');
  RULES = RULES.replace(/app\.fps = 25\./, 'app.fps = 30.');
  RULES = RULES.replace('MY SCRIPT / IDEA:', function () { return DOC + '\n' + 'MY SCRIPT / IDEA:'; });
})();
