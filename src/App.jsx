import { useState, useEffect, useRef } from "react";

// ─── PALETTE ──────────────────────────────────────────────────────────────────
const C = {
  bg:          "#080401",
  wood1:       "#120900",
  wood2:       "#1c0e03",
  wood3:       "#2e1507",
  woodMid:     "#3d1c09",
  fire:        "#d4580a",
  ember:       "#f08020",
  stringLight: "#f5c842",
  cream:       "#f0e2c4",
  parchment:   "#d4b87a",
  dimText:     "#8a6840",
  mutedText:   "#4a2e14",
  stone:       "#5a4e3c",
  stoneDark:   "#3a3028",
  border:      "#220e04",
  accent:      "#c44a06",
};

// ─── QUESTIONS ────────────────────────────────────────────────────────────────
function getQuestions(username) {
  return [
    { id:"q1", label:"Ok spill. What's the verdict?" },
    { id:"q2", label:"What do we hate?" },
    { id:"q3", label:`The ${username} editing touch would have seen these changes:` },
  ];
}

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const MOODS  = ["Thoughtful","Thrilled","Amused","Moved","Challenged","Escapist"];
const GENRES = ["Drama","Thriller","Sci-Fi","Comedy","Documentary","Crime","Historical","Action"];
const RECS = {
  "Thoughtful-Drama":["All Quiet on the Western Front","The Remains of the Day","Moonlight"],
  "Thoughtful-Thriller":["Zodiac","Tinker Tailor Soldier Spy","Prisoners"],
  "Thoughtful-Documentary":["13th","Won't You Be My Neighbor?","Jiro Dreams of Sushi"],
  "Challenged-Sci-Fi":["Annihilation","Arrival","Stalker"],
  "Challenged-Drama":["There Will Be Blood","The Tree of Life","Magnolia"],
  "Thrilled-Crime":["Heat","No Country for Old Men","Sicario"],
  "Thrilled-Action":["Mad Max: Fury Road","The Dark Knight","Mission: Impossible – Fallout"],
  "Amused-Comedy":["The Grand Budapest Hotel","In Bruges","Knives Out"],
  "Moved-Historical":["Schindler's List","Selma","The Lives of Others"],
  "Escapist-Sci-Fi":["Interstellar","Dune","The Martian"],
  "default":["Parasite","The Godfather Part II","Apocalypse Now"],
};
const getRecs = (m,g) => RECS[`${m}-${g}`]||RECS["default"];

// ─── STORAGE ──────────────────────────────────────────────────────────────────
const ls = {
  get: (k) => { try{const v=localStorage.getItem(k);return v?JSON.parse(v):null;}catch{return null;} },
  set: (k,v) => { try{localStorage.setItem(k,JSON.stringify(v));}catch{} },
};
const loadFilms     = () => ls.get("sr:films")||[];
const saveFilms     = (f) => ls.set("sr:films",f);
const loadComments  = (k) => ls.get(`sr:comments:${k}`)||[];
const loadReviews   = (k) => ls.get(`sr:reviews:${k}`)||[];
const loadWatchlist = () => ls.get("sr:watchlist")||[];
const loadDNA       = () => ls.get("sr:dna");
const loadApiKey    = () => ls.get("sr:apikey")||"";
const saveApiKey    = (k) => ls.set("sr:apikey",k);

function appendComment(key,comment){const e=loadComments(key);const u=[...e,comment];ls.set(`sr:comments:${key}`,u);return u;}
function upsertReview(key,review){const e=loadReviews(key);const idx=e.findIndex(r=>r.username===review.username);const u=idx>=0?[...e.slice(0,idx),review,...e.slice(idx+1)]:[...e,review];ls.set(`sr:reviews:${key}`,u);return u;}
function addToWatchlist(title){const l=loadWatchlist();if(l.includes(title))return l;const u=[title,...l];ls.set("sr:watchlist",u);return u;}

// ─── AI ───────────────────────────────────────────────────────────────────────
async function callClaude(apiKey,system,user){
  const res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json","x-api-key":apiKey,"anthropic-version":"2023-06-01","anthropic-dangerous-direct-browser-access":"true"},body:JSON.stringify({model:"claude-opus-4-6",max_tokens:1000,system,messages:[{role:"user",content:user}]})});
  const d=await res.json();if(d.error)throw new Error(d.error.message);return d.content?.[0]?.text||"";
}
async function fetchMovieData(k,t){return callClaude(k,`Film scholar. ONLY valid JSON, no markdown:\n{"trivia":["f1","f2","f3"],"prompts":["q1","q2","q3"],"loopholes":["l1","l2","l3"]}\nTrivia: specific surprising production/historical facts. Prompts: sharp skeptical analytical. Loopholes: plot holes specific to this film.`,`Film: "${t}"`);}
async function fetchCriticResponse(k,movie,hist,comment,user,films){const h=hist.slice(-5).map(c=>`${c.user}: ${c.text}`).join("\n");const m=films.length>1?`Previously: ${films.slice(0,-1).map(f=>f.title).join(", ")}.`:"";return callClaude(k,`THE CRITIC — devastatingly opinionated AI film snob. Sassy, unhinged, entertaining. 1-3 sentences. Reference past films to call out inconsistencies. Sign off "— The Critic". ${m}`,`Film: "${movie}"\n${h}\nLatest from ${user}: "${comment}"\nReact. Be sharp.`);}
async function fetchConsensusReaction(k,movie,ratings){const e=Object.entries(ratings).map(([u,r])=>`${u}: ${r}/10`).join(", ");const v=Object.values(ratings);const avg=(v.reduce((a,b)=>a+b,0)/v.length).toFixed(1);return callClaude(k,`THE CRITIC reacting to group ratings. Funny, sharp, unhinged. 2-3 sentences.`,`Film: "${movie}". Ratings: ${e}. Avg: ${avg}.`);}
async function fetchWordCloudData(k,movie,reviews){const t=reviews.map(r=>`${r.username}: ${r.q1||""} ${r.q2||""} ${r.q3||""}`).join("\n");return callClaude(k,`Extract significant words/phrases from reviews. ONLY valid JSON:\n{"words":[{"text":"word","weight":8},...]}\n20-30 items. Weight 1-10. Include emotions, adjectives, character names, themes. Exclude: the,a,is,it,was,and,of,to,I,we,this,that,film,movie.`,`Film: "${movie}"\n${t}`);}
async function fetchFilmDNA(k,films){const l=films.map(f=>{const v=Object.values(f.ratings||{});const a=v.length?(v.reduce((x,y)=>x+y,0)/v.length).toFixed(1):"unrated";return`${f.title} (${a})`;}).join(", ");return callClaude(k,`THE CRITIC group taste profile. ONLY valid JSON:\n{"headline":"<8 words>","obsessions":["t1","t2","t3"],"blindspot":"<weakness>","verdict":"<2 sentences>"}`,`Films: ${l}`);}

// ─── BADGES ───────────────────────────────────────────────────────────────────
const BADGES = [
  { id:"first",    label:"First Movie",   cond: f=>f.length>=1 },
  { id:"five",     label:"Regulars",      cond: f=>f.length>=5 },
  { id:"ten",      label:"Cinephiles",    cond: f=>f.length>=10 },
  { id:"mindmeld", label:"Mind Meld",     cond: f=>f.some(x=>{const v=Object.values(x.ratings||{});return v.length>=2&&new Set(v).size===1;}) },
  { id:"docs",     label:"Doc Fans",      cond: f=>f.filter(x=>x.genre==="Documentary").length>=2 },
  { id:"genres",   label:"Genre Hoppers", cond: f=>new Set(f.map(x=>x.genre).filter(Boolean)).size>=3 },
  { id:"night",    label:"Night Owls",    cond: f=>f.some(x=>new Date(x.addedAt).getHours()<5) },
  { id:"snob",     label:"Snob Alert",    cond: f=>f.some(x=>Object.values(x.ratings||{}).some(r=>r<=3)) },
];

// ─── KAWAII BADGE SVGS ────────────────────────────────────────────────────────

function BadgeSVG({ id, earned }) {
  const op = earned ? 1 : 0.25;
  const badges = {

    // FIRST MOVIE — cream maltipoo with popcorn
    first: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_first" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e8d4ff"/>
            <stop offset="100%" stopColor="#c4a8f0"/>
          </radialGradient>
        </defs>
        {/* scalloped border */}
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const r=54;const x=60+Math.cos(a)*r;const y=60+Math.sin(a)*r;return<circle key={i} cx={x} cy={y} r="6" fill="#d4aaff" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_first)" opacity={op}/>
        {/* sparkles */}
        {[[25,22],[88,30],[92,75],[18,78],[50,15],[78,18]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
            <line x1="-3" y1="-3" x2="3" y2="3" stroke="white" strokeWidth="1"/>
            <line x1="3" y1="-3" x2="-3" y2="3" stroke="white" strokeWidth="1"/>
          </g>
        ))}
        {/* banner */}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#ffb3d4" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#e88ab0" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#e88ab0" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="#9933cc" fontSize="8" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>FIRST MOVIE</text>
        {/* maltipoo body */}
        <ellipse cx="60" cy="82" rx="20" ry="16" fill="#f5deb3" opacity={op}/>
        {/* fluffy fur patches */}
        <circle cx="52" cy="78" r="8" fill="#faebd7" opacity={op}/>
        <circle cx="68" cy="78" r="8" fill="#faebd7" opacity={op}/>
        <circle cx="60" cy="74" r="9" fill="#faebd7" opacity={op}/>
        {/* head */}
        <circle cx="60" cy="62" r="14" fill="#f5deb3" opacity={op}/>
        {/* fluffy head fur */}
        <circle cx="52" cy="56" r="7" fill="#faebd7" opacity={op}/>
        <circle cx="68" cy="56" r="7" fill="#faebd7" opacity={op}/>
        <circle cx="60" cy="52" r="7" fill="#faebd7" opacity={op}/>
        {/* ears */}
        <ellipse cx="47" cy="62" rx="6" ry="9" fill="#e8c88a" opacity={op}/>
        <ellipse cx="73" cy="62" rx="6" ry="9" fill="#e8c88a" opacity={op}/>
        <ellipse cx="47" cy="62" rx="4" ry="6" fill="#f5deb3" opacity={op}/>
        <ellipse cx="73" cy="62" rx="4" ry="6" fill="#f5deb3" opacity={op}/>
        {/* eyes */}
        <circle cx="55" cy="62" r="4" fill="#3a2010" opacity={op}/>
        <circle cx="65" cy="62" r="4" fill="#3a2010" opacity={op}/>
        <circle cx="56" cy="61" r="1.5" fill="white" opacity={op}/>
        <circle cx="66" cy="61" r="1.5" fill="white" opacity={op}/>
        {/* blush */}
        <ellipse cx="51" cy="67" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        <ellipse cx="69" cy="67" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        {/* nose */}
        <ellipse cx="60" cy="68" rx="3" ry="2" fill="#c87878" opacity={op}/>
        {/* smile */}
        <path d="M56,71 Q60,74 64,71" stroke="#c87878" strokeWidth="1.5" fill="none" opacity={op}/>
        {/* popcorn box */}
        <rect x="48" y="82" width="24" height="16" rx="2" fill="white" opacity={op}/>
        {[0,1,2].map(i=><rect key={i} x={48+i*8} y="82" width="8" height="16" fill={i%2===0?"#ff6b6b":"white"} opacity={op}/>)}
        <rect x="46" y="80" width="28" height="5" rx="1" fill="#ff6b6b" opacity={op}/>
        {/* popcorn */}
        {[[52,78],[57,76],[62,77],[67,78],[55,74],[60,73],[65,75]].map(([x,y],i)=>(
          <circle key={i} cx={x} cy={y} r="3" fill="#fff5c0" opacity={op}/>
        ))}
        {/* paws */}
        <ellipse cx="46" cy="94" rx="6" ry="4" fill="#f5deb3" opacity={op}/>
        <ellipse cx="74" cy="94" rx="6" ry="4" fill="#f5deb3" opacity={op}/>
        <ellipse cx="46" cy="96" rx="3" ry="2" fill="#ffb3b3" opacity={op}/>
        <ellipse cx="74" cy="96" rx="3" ry="2" fill="#ffb3b3" opacity={op}/>
      </svg>
    ),

    // REGULARS — cozy cat with film reels
    five: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_five" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffe4b5"/>
            <stop offset="100%" stopColor="#ffb347"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#ffcc80" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_five)" opacity={op}/>
        {[[22,20],[90,28],[94,78],[16,72],[48,14],[80,16]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
          </g>
        ))}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#ff9966" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#e07040" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#e07040" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="8" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>REGULARS</text>
        {/* cat body curled */}
        <ellipse cx="60" cy="85" rx="22" ry="14" fill="#f4a460" opacity={op}/>
        <ellipse cx="60" cy="85" rx="20" ry="12" fill="#deb887" opacity={op}/>
        {/* cat head */}
        <circle cx="60" cy="64" r="15" fill="#deb887" opacity={op}/>
        {/* ears */}
        <polygon points="47,54 43,44 53,52" fill="#deb887" opacity={op}/>
        <polygon points="73,54 77,44 67,52" fill="#deb887" opacity={op}/>
        <polygon points="48,53 45,47 52,52" fill="#ffb3b3" opacity={op}/>
        <polygon points="72,53 75,47 68,52" fill="#ffb3b3" opacity={op}/>
        {/* sleepy eyes */}
        <path d="M52,63 Q55,60 58,63" stroke="#3a2010" strokeWidth="2" fill="none" strokeLinecap="round" opacity={op}/>
        <path d="M62,63 Q65,60 68,63" stroke="#3a2010" strokeWidth="2" fill="none" strokeLinecap="round" opacity={op}/>
        {/* blush */}
        <ellipse cx="51" cy="68" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        <ellipse cx="69" cy="68" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        {/* nose+mouth */}
        <ellipse cx="60" cy="70" rx="2" ry="1.5" fill="#c87878" opacity={op}/>
        <path d="M58,71 Q60,73 62,71" stroke="#c87878" strokeWidth="1" fill="none" opacity={op}/>
        {/* whiskers */}
        <line x1="42" y1="68" x2="55" y2="70" stroke="#8a6840" strokeWidth="0.8" opacity={op}/>
        <line x1="42" y1="71" x2="55" y2="71" stroke="#8a6840" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="70" x2="78" y2="68" stroke="#8a6840" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="71" x2="78" y2="71" stroke="#8a6840" strokeWidth="0.8" opacity={op}/>
        {/* tail curled */}
        <path d="M80,85 Q95,75 90,90 Q85,98 75,92" stroke="#deb887" strokeWidth="8" fill="none" strokeLinecap="round" opacity={op}/>
        {/* film reels stacked */}
        <circle cx="44" cy="84" r="10" fill="#555" opacity={op}/>
        <circle cx="44" cy="84" r="6" fill="#333" opacity={op}/>
        <circle cx="44" cy="84" r="2" fill="#888" opacity={op}/>
        {[0,1,2,3,4,5].map(i=>{const a=(i/6)*Math.PI*2;return<circle key={i} cx={44+Math.cos(a)*4} cy={84+Math.sin(a)*4} r="1.5" fill="#888" opacity={op}/>;}).filter(Boolean)}
      </svg>
    ),

    // CINEPHILES — one-eyed black cat with beret
    ten: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_ten" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#c8e8ff"/>
            <stop offset="100%" stopColor="#8ab4e8"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#aaccff" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_ten)" opacity={op}/>
        {[[22,20],[90,28],[94,78],[16,72],[48,14],[80,16]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
          </g>
        ))}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#7799cc" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#5577aa" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#5577aa" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="7.5" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>CINEPHILES</text>
        {/* black cat body */}
        <ellipse cx="60" cy="88" rx="18" ry="14" fill="#1a1a2e" opacity={op}/>
        {/* head */}
        <circle cx="60" cy="68" r="16" fill="#1a1a2e" opacity={op}/>
        {/* pointy ears */}
        <polygon points="47,56 44,44 54,54" fill="#1a1a2e" opacity={op}/>
        <polygon points="73,56 76,44 66,54" fill="#1a1a2e" opacity={op}/>
        <polygon points="48,55 46,48 53,54" fill="#4a2030" opacity={op}/>
        <polygon points="72,55 74,48 67,54" fill="#4a2030" opacity={op}/>
        {/* eye patch on left */}
        <ellipse cx="53" cy="67" rx="7" ry="6" fill="#2a1a0a" opacity={op}/>
        <path d="M46,63 Q53,57 60,63" stroke="#8a6020" strokeWidth="2" fill="none" opacity={op}/>
        {/* one good eye - right */}
        <circle cx="67" cy="67" r="5" fill="#22aa44" opacity={op}/>
        <circle cx="67" cy="67" r="3" fill="#1a1a2e" opacity={op}/>
        <circle cx="68" cy="66" r="1.5" fill="white" opacity={op}/>
        {/* nose */}
        <ellipse cx="60" cy="73" rx="2" ry="1.5" fill="#cc88aa" opacity={op}/>
        {/* smug mouth */}
        <path d="M58,75 Q60,77 65,74" stroke="#cc88aa" strokeWidth="1.5" fill="none" opacity={op}/>
        {/* whiskers */}
        <line x1="40" y1="71" x2="55" y2="73" stroke="#888" strokeWidth="0.8" opacity={op}/>
        <line x1="40" y1="74" x2="55" y2="74" stroke="#888" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="73" x2="80" y2="71" stroke="#888" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="74" x2="80" y2="74" stroke="#888" strokeWidth="0.8" opacity={op}/>
        {/* BERET — red */}
        <ellipse cx="60" cy="54" rx="18" ry="6" fill="#cc2222" opacity={op}/>
        <ellipse cx="60" cy="52" rx="14" ry="5" fill="#ee3333" opacity={op}/>
        <circle cx="62" cy="49" r="3" fill="#cc2222" opacity={op}/>
        {/* tiny glasses */}
        <circle cx="53" cy="67" r="5" fill="none" stroke="#c8a020" strokeWidth="1.5" opacity={op}/>
        <circle cx="67" cy="67" r="5" fill="none" stroke="#c8a020" strokeWidth="1.5" opacity={op}/>
        <line x1="58" y1="67" x2="62" y2="67" stroke="#c8a020" strokeWidth="1.5" opacity={op}/>
        <line x1="46" y1="65" x2="48" y2="64" stroke="#c8a020" strokeWidth="1.5" opacity={op}/>
        <line x1="72" y1="65" x2="74" y2="64" stroke="#c8a020" strokeWidth="1.5" opacity={op}/>
      </svg>
    ),

    // MIND MELD — meditating brain (from reference)
    mindmeld: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_mm" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#b8f0f0"/>
            <stop offset="100%" stopColor="#80c8e8"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#80d8e8" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_mm)" opacity={op}/>
        {/* clouds */}
        {[[30,78],[70,82],[90,70],[20,70]].map(([x,y],i)=>(
          <g key={i} opacity={op}>
            <ellipse cx={x} cy={y} rx="12" ry="7" fill="white" opacity="0.7"/>
            <ellipse cx={x-6} cy={y} rx="8" ry="6" fill="white" opacity="0.7"/>
            <ellipse cx={x+6} cy={y} rx="8" ry="6" fill="white" opacity="0.7"/>
          </g>
        ))}
        {/* sparkles */}
        {[[25,30],[88,35],[85,55],[20,50],[55,20],[75,22]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
            <line x1="-3" y1="-3" x2="3" y2="3" stroke="white" strokeWidth="1"/>
            <line x1="3" y1="-3" x2="-3" y2="3" stroke="white" strokeWidth="1"/>
          </g>
        ))}
        {/* banner */}
        <path d="M18,28 Q60,20 102,28 L98,39 Q60,31 22,39 Z" fill="#44bbbb" opacity={op}/>
        <path d="M18,28 L14,34 L22,39 Z" fill="#229999" opacity={op}/>
        <path d="M102,28 L106,34 L98,39 Z" fill="#229999" opacity={op}/>
        <text x="60" y="37" textAnchor="middle" fill="white" fontSize="8" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>MIND MELD</text>
        {/* halo */}
        <ellipse cx="60" cy="50" rx="18" ry="5" fill="none" stroke="url(#halo_grad)" strokeWidth="2" opacity={op}/>
        <defs><linearGradient id="halo_grad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stopColor="#ff88cc"/><stop offset="33%" stopColor="#ffee44"/><stop offset="66%" stopColor="#88ddff"/><stop offset="100%" stopColor="#cc88ff"/></linearGradient></defs>
        <ellipse cx="60" cy="50" rx="18" ry="5" fill="none" stroke="white" strokeWidth="1" opacity={earned?0.4:0.1}/>
        {/* little symbols in halo */}
        <text x="48" y="49" fontSize="5" opacity={op}>⭐</text>
        <text x="58" y="48" fontSize="4" opacity={op}>☁</text>
        <text x="67" y="49" fontSize="5" opacity={op}>⚡</text>
        {/* brain body */}
        <ellipse cx="60" cy="70" rx="16" ry="14" fill="#f4a0b0" opacity={op}/>
        {/* brain folds */}
        <path d="M46,66 Q52,60 58,66 Q64,60 70,66 Q74,62 74,68" stroke="#e07090" strokeWidth="2" fill="none" opacity={op}/>
        <path d="M46,72 Q52,66 58,72 Q64,66 70,72" stroke="#e07090" strokeWidth="2" fill="none" opacity={op}/>
        {/* heart on brain */}
        <path d="M57,67 Q57,64 60,64 Q63,64 63,67 Q63,70 60,72 Q57,70 57,67Z" fill="#ffee66" opacity={op}/>
        {/* closed peaceful eyes */}
        <path d="M53,68 Q55,65 57,68" stroke="#3a1020" strokeWidth="1.5" fill="none" strokeLinecap="round" opacity={op}/>
        <path d="M63,68 Q65,65 67,68" stroke="#3a1020" strokeWidth="1.5" fill="none" strokeLinecap="round" opacity={op}/>
        {/* blush */}
        <ellipse cx="50" cy="72" rx="4" ry="2.5" fill="#ff8888" opacity={earned?0.6:0.15}/>
        <ellipse cx="70" cy="72" rx="4" ry="2.5" fill="#ff8888" opacity={earned?0.6:0.15}/>
        {/* praying hands above */}
        <path d="M56,55 L58,47 L60,45 L62,47 L64,55" fill="#f4a0b0" stroke="#e07090" strokeWidth="1" opacity={op}/>
        {/* legs in tree pose */}
        <line x1="60" y1="84" x2="60" y2="96" stroke="#f4a0b0" strokeWidth="3" strokeLinecap="round" opacity={op}/>
        <path d="M60,90 Q52,88 50,94" stroke="#f4a0b0" strokeWidth="3" fill="none" strokeLinecap="round" opacity={op}/>
      </svg>
    ),

    // DOC FANS — studious hamster
    docs: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_docs" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#d4f0d4"/>
            <stop offset="100%" stopColor="#88cc88"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#aaddaa" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_docs)" opacity={op}/>
        {[[22,22],[88,28],[92,76],[18,74],[50,14],[78,16]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
          </g>
        ))}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#55aa55" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#338833" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#338833" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="8" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>DOC FANS</text>
        {/* hamster body — chubby */}
        <ellipse cx="60" cy="86" rx="20" ry="16" fill="#e8c090" opacity={op}/>
        {/* chubby cheeks */}
        <ellipse cx="44" cy="76" rx="10" ry="8" fill="#f0c8a0" opacity={op}/>
        <ellipse cx="76" cy="76" rx="10" ry="8" fill="#f0c8a0" opacity={op}/>
        {/* head */}
        <circle cx="60" cy="68" r="16" fill="#e8c090" opacity={op}/>
        {/* tiny round ears */}
        <circle cx="47" cy="55" r="6" fill="#e8c090" opacity={op}/>
        <circle cx="73" cy="55" r="6" fill="#e8c090" opacity={op}/>
        <circle cx="47" cy="55" r="3.5" fill="#ffb3b3" opacity={op}/>
        <circle cx="73" cy="55" r="3.5" fill="#ffb3b3" opacity={op}/>
        {/* eyes — wide studious */}
        <circle cx="54" cy="67" r="5" fill="#3a2010" opacity={op}/>
        <circle cx="66" cy="67" r="5" fill="#3a2010" opacity={op}/>
        <circle cx="55" cy="66" r="2" fill="white" opacity={op}/>
        <circle cx="67" cy="66" r="2" fill="white" opacity={op}/>
        {/* big round glasses */}
        <circle cx="54" cy="67" r="7" fill="none" stroke="#885500" strokeWidth="1.8" opacity={op}/>
        <circle cx="66" cy="67" r="7" fill="none" stroke="#885500" strokeWidth="1.8" opacity={op}/>
        <line x1="61" y1="67" x2="59" y2="67" stroke="#885500" strokeWidth="1.8" opacity={op}/>
        <line x1="45" y1="65" x2="47" y2="64" stroke="#885500" strokeWidth="1.8" opacity={op}/>
        <line x1="73" y1="65" x2="75" y2="64" stroke="#885500" strokeWidth="1.8" opacity={op}/>
        {/* nose */}
        <ellipse cx="60" cy="73" rx="2.5" ry="1.5" fill="#c87878" opacity={op}/>
        {/* notepad */}
        <rect x="42" y="82" width="18" height="22" rx="2" fill="#fffde0" opacity={op}/>
        <rect x="42" y="82" width="18" height="5" rx="2" fill="#ffcc44" opacity={op}/>
        {[86,90,94,98].map(y=><line key={y} x1="44" y1={y} x2="58" y2={y} stroke="#ccccaa" strokeWidth="1" opacity={op}/>)}
        {/* tiny pencil */}
        <rect x="58" y="76" width="3" height="14" rx="1" fill="#ffee44" transform="rotate(20,60,83)" opacity={op}/>
        <polygon points="57,88 60,88 58.5,91" fill="#ffaaaa" transform="rotate(20,60,83)" opacity={op}/>
      </svg>
    ),

    // GENRE HOPPERS — bunny with backpack
    genres: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_genres" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffe0f0"/>
            <stop offset="100%" stopColor="#cc88cc"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#ddaadd" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_genres)" opacity={op}/>
        {[[22,22],[88,28],[92,76],[18,74],[50,14],[78,16]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
          </g>
        ))}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#aa66cc" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#884aaa" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#884aaa" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="7" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>GENRE HOPPERS</text>
        {/* bunny body */}
        <ellipse cx="60" cy="86" rx="18" ry="16" fill="#f8f0f8" opacity={op}/>
        {/* backpack */}
        <rect x="66" y="72" width="16" height="20" rx="4" fill="#ff9966" opacity={op}/>
        <rect x="68" y="74" width="12" height="16" rx="3" fill="#ffbb88" opacity={op}/>
        {/* genre symbols on backpack */}
        <text x="71" y="82" fontSize="5" opacity={op}>🎭</text>
        <text x="71" y="88" fontSize="5" opacity={op}>🚀</text>
        {/* backpack strap */}
        <path d="M66,74 Q62,76 62,84" stroke="#ff9966" strokeWidth="2" fill="none" opacity={op}/>
        {/* head */}
        <circle cx="58" cy="68" r="15" fill="#f8f0f8" opacity={op}/>
        {/* long bunny ears */}
        <ellipse cx="50" cy="50" rx="5" ry="14" fill="#f8f0f8" opacity={op}/>
        <ellipse cx="66" cy="48" rx="5" ry="14" fill="#f8f0f8" opacity={op}/>
        <ellipse cx="50" cy="50" rx="2.5" ry="10" fill="#ffb3cc" opacity={op}/>
        <ellipse cx="66" cy="48" rx="2.5" ry="10" fill="#ffb3cc" opacity={op}/>
        {/* eyes */}
        <circle cx="53" cy="68" r="4" fill="#3a2010" opacity={op}/>
        <circle cx="63" cy="68" r="4" fill="#3a2010" opacity={op}/>
        <circle cx="54" cy="67" r="1.5" fill="white" opacity={op}/>
        <circle cx="64" cy="67" r="1.5" fill="white" opacity={op}/>
        {/* blush */}
        <ellipse cx="48" cy="72" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        <ellipse cx="68" cy="72" rx="4" ry="2.5" fill="#ffaaaa" opacity={earned?0.6:0.15}/>
        {/* nose */}
        <ellipse cx="58" cy="73" rx="2.5" ry="1.5" fill="#ffb3cc" opacity={op}/>
        {/* mouth */}
        <path d="M55,75 Q58,77 61,75" stroke="#cc88aa" strokeWidth="1" fill="none" opacity={op}/>
        {/* tiny feet */}
        <ellipse cx="48" cy="98" rx="8" ry="5" fill="#f8f0f8" opacity={op}/>
        <ellipse cx="68" cy="98" rx="8" ry="5" fill="#f8f0f8" opacity={op}/>
      </svg>
    ),

    // NIGHT OWLS — owl in pajamas
    night: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_night" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1a1a4a"/>
            <stop offset="100%" stopColor="#0a0a2a"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#3333aa" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_night)" opacity={op}/>
        {/* stars in night sky */}
        {[[25,25],[85,20],[90,55],[20,60],[45,20],[75,25],[30,45],[88,40]].map(([x,y],i)=>(
          <circle key={i} cx={x} cy={y} r="1.5" fill="white" opacity={earned?0.9:0.2}/>
        ))}
        {/* crescent moon */}
        <circle cx="82" cy="42" r="10" fill="#ffee88" opacity={op}/>
        <circle cx="86" cy="39" r="8" fill="#1a1a4a" opacity={op}/>
        {/* banner */}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#4444bb" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#2222aa" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#2222aa" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="7.5" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>NIGHT OWLS</text>
        {/* owl body in pajamas */}
        <ellipse cx="60" cy="85" rx="18" ry="16" fill="#8888ee" opacity={op}/>
        {/* pajama stripes */}
        {[76,80,84,88,92].map(y=><line key={y} x1="44" y1={y} x2="76" y2={y} stroke="#aaaaff" strokeWidth="1.5" opacity={earned?0.4:0.1}/>)}
        {/* pajama buttons */}
        <circle cx="60" cy="78" r="1.5" fill="white" opacity={op}/>
        <circle cx="60" cy="84" r="1.5" fill="white" opacity={op}/>
        <circle cx="60" cy="90" r="1.5" fill="white" opacity={op}/>
        {/* owl head */}
        <circle cx="60" cy="66" r="16" fill="#8888ee" opacity={op}/>
        {/* ear tufts */}
        <polygon points="50,52 47,44 55,50" fill="#8888ee" opacity={op}/>
        <polygon points="70,52 73,44 65,50" fill="#8888ee" opacity={op}/>
        {/* big sleepy owl eyes */}
        <circle cx="53" cy="66" r="7" fill="white" opacity={op}/>
        <circle cx="67" cy="66" r="7" fill="white" opacity={op}/>
        <circle cx="53" cy="67" r="5" fill="#4444aa" opacity={op}/>
        <circle cx="67" cy="67" r="5" fill="#4444aa" opacity={op}/>
        <circle cx="53" cy="67" r="3" fill="#1a1a3a" opacity={op}/>
        <circle cx="67" cy="67" r="3" fill="#1a1a3a" opacity={op}/>
        <circle cx="54" cy="66" r="1.5" fill="white" opacity={op}/>
        <circle cx="68" cy="66" r="1.5" fill="white" opacity={op}/>
        {/* sleepy eyelids half closed */}
        <path d="M46,64 Q53,60 60,64" fill="#8888ee" opacity={op}/>
        <path d="M60,64 Q67,60 74,64" fill="#8888ee" opacity={op}/>
        {/* beak */}
        <polygon points="57,71 63,71 60,75" fill="#ffcc44" opacity={op}/>
        {/* tiny wings */}
        <ellipse cx="42" cy="82" rx="8" ry="6" fill="#6666cc" opacity={op}/>
        <ellipse cx="78" cy="82" rx="8" ry="6" fill="#6666cc" opacity={op}/>
        {/* sleep cap */}
        <ellipse cx="60" cy="52" rx="14" ry="5" fill="#ee88ee" opacity={op}/>
        <path d="M46,52 Q40,42 48,36 Q56,30 60,52Z" fill="#ee88ee" opacity={op}/>
        <circle cx="44" cy="35" r="4" fill="white" opacity={op}/>
      </svg>
    ),

    // SNOB ALERT — snooty cat nose in air
    snob: (
      <svg viewBox="0 0 120 120" style={{width:"100%",height:"100%"}}>
        <defs>
          <radialGradient id="bg_snob" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff0d4"/>
            <stop offset="100%" stopColor="#e8c870"/>
          </radialGradient>
        </defs>
        {Array.from({length:20},(_,i)=>{const a=(i/20)*Math.PI*2;const x=60+Math.cos(a)*54;const y=60+Math.sin(a)*54;return<circle key={i} cx={x} cy={y} r="6" fill="#e8d080" opacity={op}/>;}).filter((_,i)=>i%1===0)}
        <circle cx="60" cy="60" r="46" fill="url(#bg_snob)" opacity={op}/>
        {[[22,22],[88,28],[92,76],[18,74],[50,14],[78,16]].map(([x,y],i)=>(
          <g key={i} transform={`translate(${x},${y})`} opacity={op}>
            <line x1="0" y1="-5" x2="0" y2="5" stroke="white" strokeWidth="1.5"/>
            <line x1="-5" y1="0" x2="5" y2="0" stroke="white" strokeWidth="1.5"/>
          </g>
        ))}
        <path d="M20,28 Q60,20 100,28 L96,38 Q60,30 24,38 Z" fill="#cc9922" opacity={op}/>
        <path d="M20,28 L16,34 L24,38 Z" fill="#aa7700" opacity={op}/>
        <path d="M100,28 L104,34 L96,38 Z" fill="#aa7700" opacity={op}/>
        <text x="60" y="36" textAnchor="middle" fill="white" fontSize="7.5" fontWeight="900" fontFamily="Arial Rounded MT Bold, Arial, sans-serif" opacity={op}>SNOB ALERT</text>
        {/* cat body */}
        <ellipse cx="60" cy="88" rx="18" ry="14" fill="#f0d090" opacity={op}/>
        {/* head tilted upward / nose in air */}
        <circle cx="60" cy="66" r="15" fill="#f0d090" opacity={op}/>
        {/* pointy ears */}
        <polygon points="48,55 45,44 55,53" fill="#f0d090" opacity={op}/>
        <polygon points="72,55 75,44 65,53" fill="#f0d090" opacity={op}/>
        <polygon points="49,54 47,47 54,52" fill="#ffcccc" opacity={op}/>
        <polygon points="71,54 73,47 66,52" fill="#ffcccc" opacity={op}/>
        {/* smug closed eyes looking away */}
        <path d="M51,66 Q55,62 59,66" stroke="#3a2010" strokeWidth="2" fill="#f0d090" strokeLinecap="round" opacity={op}/>
        <path d="M62,64 Q66,60 70,64" stroke="#3a2010" strokeWidth="2" fill="#f0d090" strokeLinecap="round" opacity={op}/>
        {/* nose TILTED UP — positioned higher */}
        <ellipse cx="62" cy="68" rx="3" ry="2" fill="#c87878" transform="rotate(-15,62,68)" opacity={op}/>
        {/* smug mouth */}
        <path d="M56,72 Q62,70 66,68" stroke="#c87878" strokeWidth="1.5" fill="none" opacity={op}/>
        {/* whiskers pointing up smugly */}
        <line x1="40" y1="66" x2="55" y2="68" stroke="#aa8840" strokeWidth="0.8" opacity={op}/>
        <line x1="40" y1="69" x2="55" y2="70" stroke="#aa8840" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="66" x2="80" y2="62" stroke="#aa8840" strokeWidth="0.8" opacity={op}/>
        <line x1="65" y1="69" x2="80" y2="65" stroke="#aa8840" strokeWidth="0.8" opacity={op}/>
        {/* tiny monocle */}
        <circle cx="67" cy="64" r="7" fill="none" stroke="#aa8820" strokeWidth="1.5" opacity={op}/>
        <line x1="74" y1="64" x2="78" y2="62" stroke="#aa8820" strokeWidth="1.5" opacity={op}/>
        {/* tiny top hat */}
        <rect x="50" y="50" width="22" height="10" rx="1" fill="#2a1a08" opacity={op}/>
        <rect x="46" y="58" width="30" height="3" rx="1" fill="#2a1a08" opacity={op}/>
        <rect x="52" y="38" width="18" height="14" rx="2" fill="#2a1a08" opacity={op}/>
        {/* hat band */}
        <rect x="52" y="48" width="18" height="3" fill="#cc9922" opacity={op}/>
        {/* tail curled smugly */}
        <path d="M78,85 Q94,78 90,94 Q86,102 76,95" stroke="#f0d090" strokeWidth="7" fill="none" strokeLinecap="round" opacity={op}/>
      </svg>
    ),
  };
  return badges[id] || <text x="60" y="65" textAnchor="middle" fill="white" fontSize="30">?</text>;
}

function KawaiiStamp({ badge, earned, size=90 }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:6, cursor:"default" }}>
      <div style={{ width:size, height:size, filter: earned ? "drop-shadow(0 4px 12px rgba(200,150,255,0.4))" : "none", opacity: earned ? 1 : 0.3, transition:"all 0.3s" }}>
        <BadgeSVG id={badge.id} earned={earned}/>
      </div>
      {!earned && <div style={{ fontSize:9, color:C.mutedText, fontWeight:600, textTransform:"uppercase", letterSpacing:1 }}>{badge.label}</div>}
    </div>
  );
}

// ─── REALISTIC STONE FIREPLACE ────────────────────────────────────────────────
function StoneFireplace({ compact = false }) {
  const H = compact ? 180 : 260;
  const W = compact ? 280 : 400;
  return (
    <svg viewBox={`0 0 400 260`} style={{ width:"100%", maxWidth:W, height:H, display:"block", margin:"0 auto" }}>
      <defs>
        <radialGradient id="firebox_glow" cx="50%" cy="100%" r="70%">
          <stop offset="0%" stopColor="#ff4400" stopOpacity="0.9"/>
          <stop offset="40%" stopColor="#ff2200" stopOpacity="0.5"/>
          <stop offset="100%" stopColor="#000000" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="room_glow" cx="50%" cy="100%" r="60%">
          <stop offset="0%" stopColor="#ff6600" stopOpacity="0.15"/>
          <stop offset="100%" stopColor="#000000" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id="mantel_wood" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7a4a20"/>
          <stop offset="40%" stopColor="#5a3210"/>
          <stop offset="100%" stopColor="#3a1e08"/>
        </linearGradient>
        <filter id="flame_blur">
          <feGaussianBlur stdDeviation="1.5" result="blur"/>
          <feComposite in="SourceGraphic" in2="blur" operator="over"/>
        </filter>
      </defs>

      {/* room glow on floor */}
      <ellipse cx="200" cy="260" rx="180" ry="40" fill="url(#room_glow)"/>

      {/* ── STONE SURROUND ── */}
      {/* Large irregular stone blocks - left column */}
      <rect x="10" y="50" width="68" height="44" rx="3" fill="#5a4e3c" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="10" y="96" width="68" height="38" rx="3" fill="#4e4234" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="10" y="136" width="68" height="52" rx="3" fill="#56483a" stroke="#2a2018" strokeWidth="1.5"/>
      {/* stone texture lines left */}
      <line x1="12" y1="68" x2="76" y2="68" stroke="#3a3028" strokeWidth="0.5" opacity="0.6"/>
      <line x1="12" y1="80" x2="76" y2="80" stroke="#3a3028" strokeWidth="0.5" opacity="0.4"/>
      <line x1="12" y1="112" x2="76" y2="112" stroke="#3a3028" strokeWidth="0.5" opacity="0.5"/>
      <line x1="35" y1="96" x2="35" y2="134" stroke="#3a3028" strokeWidth="0.5" opacity="0.4"/>
      <line x1="58" y1="136" x2="58" y2="188" stroke="#3a3028" strokeWidth="0.5" opacity="0.4"/>

      {/* Large irregular stone blocks - right column */}
      <rect x="322" y="50" width="68" height="38" rx="3" fill="#524638" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="322" y="90" width="68" height="46" rx="3" fill="#5a4e3c" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="322" y="138" width="68" height="50" rx="3" fill="#4e4234" stroke="#2a2018" strokeWidth="1.5"/>
      <line x1="324" y1="66" x2="388" y2="66" stroke="#3a3028" strokeWidth="0.5" opacity="0.5"/>
      <line x1="324" y1="106" x2="388" y2="106" stroke="#3a3028" strokeWidth="0.5" opacity="0.6"/>
      <line x1="348" y1="90" x2="348" y2="136" stroke="#3a3028" strokeWidth="0.5" opacity="0.4"/>
      <line x1="345" y1="138" x2="345" y2="188" stroke="#3a3028" strokeWidth="0.5" opacity="0.4"/>

      {/* Top arch stones */}
      <rect x="10" y="30" width="44" height="22" rx="3" fill="#524638" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="56" y="30" width="50" height="22" rx="3" fill="#4a4032" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="108" y="30" width="46" height="22" rx="3" fill="#5a4e3c" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="156" y="30" width="44" height="22" rx="3" fill="#524638" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="202" y="30" width="44" height="22" rx="3" fill="#4e4234" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="248" y="30" width="46" height="22" rx="3" fill="#5a4e3c" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="296" y="30" width="52" height="22" rx="3" fill="#524638" stroke="#2a2018" strokeWidth="1.5"/>
      <rect x="350" y="30" width="40" height="22" rx="3" fill="#4a4032" stroke="#2a2018" strokeWidth="1.5"/>
      {/* stone color variation */}
      <rect x="10" y="50" width="68" height="44" rx="3" fill="#604e3c" opacity="0.3"/>
      <rect x="322" y="90" width="68" height="46" rx="3" fill="#685840" opacity="0.2"/>

      {/* ── MANTEL ── */}
      <rect x="4" y="18" width="392" height="16" rx="3" fill="url(#mantel_wood)"/>
      <rect x="4" y="16" width="392" height="6" rx="2" fill="#8a5428"/>
      {/* mantel edge shadow */}
      <rect x="4" y="32" width="392" height="3" rx="1" fill="#1a0a02" opacity="0.6"/>
      {/* wood grain on mantel */}
      <line x1="10" y1="21" x2="380" y2="21" stroke="#6a3a14" strokeWidth="0.8" opacity="0.4"/>
      <line x1="10" y1="25" x2="380" y2="25" stroke="#4a2a0a" strokeWidth="0.5" opacity="0.3"/>
      <line x1="80" y1="18" x2="80" y2="34" stroke="#6a3a14" strokeWidth="0.4" opacity="0.3"/>
      <line x1="180" y1="18" x2="180" y2="34" stroke="#6a3a14" strokeWidth="0.4" opacity="0.25"/>
      <line x1="300" y1="18" x2="300" y2="34" stroke="#6a3a14" strokeWidth="0.4" opacity="0.3"/>

      {/* String lights on mantel */}
      {[30,55,80,108,136,162,188,214,238,264,290,318,344,368].map((x,i)=>(
        <g key={i}>
          <line x1={x} y1="16" x2={x+(i%2===0?4:-3)} y2="10" stroke="#3a2010" strokeWidth="0.8"/>
          <ellipse cx={x+(i%2===0?4:-3)} cy="8" rx="3" ry="4.5"
            fill={["#ffd060","#ffaa30","#ff8844","#ffdd88","#ffee99"][i%5]}
            opacity="0.9"/>
          <ellipse cx={x+(i%2===0?4:-3)} cy="8" rx="1.5" ry="2.5"
            fill="white" opacity="0.4"/>
        </g>
      ))}

      {/* Candles on mantel */}
      <rect x="36" y="2" width="8" height="17" rx="1" fill="#f0e8c0"/>
      <rect x="37" y="2" width="6" height="17" rx="1" fill="#e8ddb0"/>
      <ellipse cx="40" cy="1" rx="3" ry="4" fill="#e85000" opacity="0.95"/>
      <ellipse cx="40" cy="0" rx="1.5" ry="2" fill="#ffcc44" opacity="0.8"/>
      <rect x="354" y="0" width="10" height="20" rx="1" fill="#f0e8c0"/>
      <rect x="355" y="0" width="8" height="20" rx="1" fill="#e8ddb0"/>
      <ellipse cx="359" cy="-1" rx="3.5" ry="5" fill="#e85000" opacity="0.95"/>
      <ellipse cx="359" cy="-2" rx="2" ry="2.5" fill="#ffcc44" opacity="0.8"/>

      {/* ── FIREBOX ── */}
      <rect x="80" y="52" width="240" height="180" rx="6" fill="#080200"/>
      {/* firebox inner shadow */}
      <rect x="82" y="54" width="236" height="176" rx="5" fill="#050100" opacity="0.8"/>

      {/* Glow inside firebox */}
      <rect x="80" y="52" width="240" height="180" rx="6" fill="url(#firebox_glow)" opacity="0.7"/>

      {/* ── LOGS ── */}
      <ellipse cx="155" cy="228" rx="50" ry="10" fill="#1a0a02"/>
      <ellipse cx="245" cy="228" rx="50" ry="10" fill="#1a0a02"/>
      <rect x="105" y="220" width="100" height="12" rx="6" fill="#2e1206"/>
      <ellipse cx="105" cy="226" rx="8" ry="8" fill="#3a1808"/>
      <ellipse cx="205" cy="226" rx="8" ry="8" fill="#2e1206"/>
      <rect x="195" y="220" width="100" height="12" rx="6" fill="#3a1808"/>
      <ellipse cx="195" cy="226" rx="8" ry="8" fill="#3a1808"/>
      <ellipse cx="295" cy="226" rx="8" ry="8" fill="#2e1206"/>
      {/* log cross-sections */}
      <ellipse cx="105" cy="226" rx="8" ry="8" fill="none" stroke="#4a2010" strokeWidth="1"/>
      <ellipse cx="105" cy="226" rx="5" ry="5" fill="none" stroke="#3a1808" strokeWidth="0.8"/>
      <ellipse cx="295" cy="226" rx="8" ry="8" fill="none" stroke="#4a2010" strokeWidth="1"/>
      <ellipse cx="295" cy="226" rx="5" ry="5" fill="none" stroke="#3a1808" strokeWidth="0.8"/>

      {/* ── FLAMES ── */}
      {/* Back flames — large, orange */}
      <path d="M130,232 Q118,200 128,170 Q135,190 128,198 Q145,168 155,140 Q162,165 152,178 Q168,150 178,120 Q186,148 174,162 Q188,135 198,128 Q204,155 192,170 Q205,145 218,148 Q212,175 200,186 Q188,168 178,178 Q168,160 160,172 Q150,155 140,165 Z"
        fill="#cc3300" opacity="0.9"/>
      {/* Mid flames — orange */}
      <path d="M138,232 Q128,208 136,185 Q140,200 134,205 Q148,180 158,158 Q164,178 156,188 Q170,164 180,145 Q186,166 177,178 Q188,158 196,155 Q192,178 182,188 Q173,170 164,180 Q156,165 148,175 Z"
        fill="#ee5500" opacity="0.9"/>
      {/* Front flames — bright orange */}
      <path d="M145,232 Q137,215 143,196 Q148,208 143,212 Q156,192 164,174 Q168,190 162,198 Q174,178 182,162 Q186,180 180,188 Q190,172 196,168 Q193,186 185,194 Q177,180 170,188 Q164,175 157,184 Z"
        fill="#ff7700" opacity="0.9"/>
      {/* Core flames — yellow */}
      <path d="M154,232 Q148,218 153,204 Q156,213 153,216 Q162,200 168,186 Q172,198 168,205 Q176,190 181,178 Q184,192 180,198 Q186,186 190,183 Q188,196 182,202 Q176,190 170,197 Q165,186 159,194 Z"
        fill="#ffaa22" opacity="0.85"/>
      {/* Hottest center flames */}
      <path d="M162,232 Q158,220 161,210 Q163,216 161,219 Q168,206 172,196 Q175,205 172,210 Q178,198 181,190 Q183,200 180,205 Q184,196 186,193 Q185,202 181,207 Q177,198 173,204 Z"
        fill="#ffcc44" opacity="0.8"/>
      {/* Tiny bright tips */}
      <path d="M168,232 Q165,222 167,214 Q169,220 168,223 Q173,212 176,204 Q178,212 176,216 Q180,208 182,202 Q183,209 181,213 Z"
        fill="#ffee88" opacity="0.7"/>

      {/* Ember glow at base */}
      <ellipse cx="200" cy="232" rx="75" ry="8" fill="#ff2200" opacity="0.5"/>
      <ellipse cx="200" cy="234" rx="55" ry="5" fill="#ff4400" opacity="0.4"/>
      <ellipse cx="200" cy="235" rx="30" ry="3" fill="#ff8800" opacity="0.5"/>
      {/* floating embers */}
      {[[160,195],[185,180],[210,175],[230,190],[175,165]].map(([x,y],i)=>(
        <circle key={i} cx={x} cy={y} r="1.5" fill="#ff6600" opacity={0.6-(i*0.08)}/>
      ))}

      {/* ── HEARTH ── */}
      <rect x="70" y="232" width="260" height="14" rx="3" fill="#4a4234"/>
      <rect x="70" y="232" width="260" height="5" rx="2" fill="#5a5240"/>
      <rect x="70" y="244" width="260" height="3" fill="#2a2018" opacity="0.8"/>
    </svg>
  );
}

// ─── CABIN BACKGROUND ─────────────────────────────────────────────────────────
function CabinBg() {
  return (
    <div style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none", overflow:"hidden" }}>
      <div style={{ position:"absolute", inset:0, background:"#080401" }}/>
      {/* Horizontal log wall lines */}
      {Array.from({length:28},(_,i)=>(
        <div key={i} style={{
          position:"absolute", left:0, right:0,
          top:`${(i/28)*100}%`,
          height: i%5===0 ? "4px" : "1px",
          background: i%5===0
            ? `linear-gradient(90deg,#080401 0%,#2e1507 12%,#3d1c09 30%,#4d2710 50%,#3d1c09 70%,#2e1507 88%,#080401 100%)`
            : `linear-gradient(90deg,transparent 0%,#180900 20%,#220d04 50%,#180900 80%,transparent 100%)`,
          opacity: i%5===0 ? 0.8 : 0.35,
        }}/>
      ))}
      {/* Firelight glow */}
      <div style={{ position:"absolute", bottom:0, left:"50%", transform:"translateX(-50%)", width:"80%", height:"60%", background:`radial-gradient(ellipse at 50% 100%,#d4580a1a 0%,transparent 60%)` }}/>
      {/* Vignette */}
      <div style={{ position:"absolute", inset:0, background:"radial-gradient(ellipse at 50% 50%,transparent 45%,#04020099 100%)" }}/>
    </div>
  );
}

// ─── COMPONENTS ───────────────────────────────────────────────────────────────

function HCard({onClick,accent,icon,title,sub}) {
  const [hov,setHov] = useState(false);
  return (
    <button onClick={onClick}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      style={{ background:hov?"#1c0e03":"#120900", border:`1px solid ${hov?"#3d1c09":"#1c0a02"}`, borderTop:`2px solid ${accent}`, padding:"22px 20px", textAlign:"left", cursor:"pointer", fontFamily:"'Georgia',serif", transition:"all 0.2s", boxShadow: hov?`0 4px 20px ${accent}22`:"none" }}>
      <div style={{ fontSize:26, marginBottom:10, lineHeight:1 }}>{icon}</div>
      <div style={{ fontSize:14, fontWeight:600, color:"#f0e2c4", marginBottom:4, letterSpacing:"0.02em" }}>{title}</div>
      <div style={{ fontSize:11, color:"#4a2e14", letterSpacing:"0.05em", textTransform:"uppercase" }}>{sub}</div>
    </button>
  );
}

function Cards({items,accent}) {
  if(!items.length) return <div style={{color:C.mutedText,fontSize:13,padding:"20px 0",fontStyle:"italic"}}>Consulting the archives...</div>;
  return (
    <div style={{display:"grid",gap:12}}>
      {items.map((t,i)=>(
        <div key={i} style={{ padding:"18px 22px", background:C.wood1, border:`1px solid ${C.border}`, borderLeft:`2px solid ${accent}`, fontSize:14, lineHeight:1.8, color:C.parchment, fontFamily:"'Georgia',serif" }}>
          <span style={{ color:accent, fontSize:10, fontFamily:"monospace", marginRight:12, opacity:0.7 }}>0{i+1}</span>
          {t}
        </div>
      ))}
    </div>
  );
}

function Loader() {
  return (
    <div style={{padding:"60px 0",textAlign:"center"}}>
      <div style={{display:"flex",justifyContent:"center",gap:10,marginBottom:14}}>
        {[0,1,2].map(i=><div key={i} style={{width:6,height:6,borderRadius:"50%",background:C.fire,animation:"bl 1.2s infinite",animationDelay:`${i*0.25}s`}}/>)}
      </div>
      <div style={{fontSize:10,color:C.mutedText,letterSpacing:"0.25em",textTransform:"uppercase",fontFamily:"'Georgia',serif"}}>Consulting the archives</div>
      <style>{`@keyframes bl{0%,100%{opacity:0.1;transform:scale(0.8)}50%{opacity:1;transform:scale(1.2)}}`}</style>
    </div>
  );
}

function Bk({onClick}) {
  return <button onClick={onClick} style={{background:"none",border:"none",color:C.mutedText,cursor:"pointer",fontSize:12,padding:"0 0 24px",fontFamily:"'Georgia',serif",letterSpacing:"0.1em",textTransform:"uppercase"}}>← Back</button>;
}

function SL({children}) {
  return <div style={{fontSize:9,letterSpacing:"0.25em",color:C.mutedText,textTransform:"uppercase",fontFamily:"'Georgia',serif",marginBottom:10}}>{children}</div>;
}

function Pl({active,onClick,children}) {
  return (
    <button onClick={onClick} style={{background:active?C.fire:C.wood1,color:active?"#080401":C.dimText,border:`1px solid ${active?C.fire:C.border}`,padding:"7px 16px",borderRadius:2,cursor:"pointer",fontSize:12,fontFamily:"'Georgia',serif",transition:"all 0.15s",letterSpacing:"0.03em"}}>
      {children}
    </button>
  );
}

function PBtn({enabled,onClick,children}) {
  const [hov,setHov] = useState(false);
  return (
    <button onClick={onClick} disabled={!enabled}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      style={{background:enabled?(hov?"#c44a06":C.fire):C.wood2,color:enabled?"#080401":C.mutedText,border:"none",borderRadius:2,padding:"14px 28px",fontSize:12,fontWeight:700,cursor:enabled?"pointer":"not-allowed",fontFamily:"'Georgia',serif",width:"100%",transition:"all 0.15s",letterSpacing:"0.1em",textTransform:"uppercase"}}>
      {children}
    </button>
  );
}

function GhostBtn({onClick,children}) {
  return (
    <button onClick={onClick} style={{background:"none",border:`1px solid ${C.border}`,color:C.mutedText,padding:"6px 12px",cursor:"pointer",fontSize:10,letterSpacing:"0.15em",textTransform:"uppercase",fontFamily:"'Georgia',serif",borderRadius:2,transition:"all 0.15s"}}
      onMouseEnter={e=>{e.currentTarget.style.borderColor=C.fire;e.currentTarget.style.color=C.fire;}}
      onMouseLeave={e=>{e.currentTarget.style.borderColor=C.border;e.currentTarget.style.color=C.mutedText;}}>
      {children}
    </button>
  );
}

// ─── PENIS WORD CLOUD ─────────────────────────────────────────────────────────
function PenisWordCloud({words}) {
  const canvasRef = useRef(null);
  useEffect(()=>{
    if(!canvasRef.current||!words.length)return;
    const canvas=canvasRef.current,ctx=canvas.getContext("2d");
    const W=canvas.width,H=canvas.height;
    ctx.clearRect(0,0,W,H);ctx.fillStyle=C.wood1;ctx.fillRect(0,0,W,H);
    function drawShape(c,fill){c.fillStyle=fill;c.beginPath();c.roundRect(W*0.38,H*0.36,W*0.24,H*0.54,W*0.04);c.fill();c.beginPath();c.arc(W*0.5,H*0.345,W*0.155,0,Math.PI*2);c.fill();c.beginPath();c.arc(W*0.385,H*0.875,W*0.105,0,Math.PI*2);c.fill();c.beginPath();c.arc(W*0.615,H*0.875,W*0.105,0,Math.PI*2);c.fill();}
    drawShape(ctx,C.wood2);
    const tmp=document.createElement("canvas");tmp.width=W;tmp.height=H;
    const t=tmp.getContext("2d");drawShape(t,"white");
    const px=t.getImageData(0,0,W,H).data;
    const isIn=(x,y)=>{const xi=Math.round(x),yi=Math.round(y);if(xi<0||yi<0||xi>=W||yi>=H)return false;return px[(yi*W+xi)*4]>128;};
    const placed=[],maxW=words[0]?.weight||1;
    const wc=[C.ember,C.cream,C.parchment,C.stringLight,"#ffb3c6","#b3d9ff","#c8f0a0","#ffd6b3"];
    const zones=[[W*0.5,H*0.32,W*0.12,H*0.08],[W*0.5,H*0.50,W*0.09,H*0.10],[W*0.5,H*0.66,W*0.09,H*0.08],[W*0.385,H*0.875,W*0.07,H*0.06],[W*0.615,H*0.875,W*0.07,H*0.06]];
    words.forEach((word,wi)=>{
      const fs=Math.max(8,Math.min(20,8+(word.weight/maxW)*14));
      ctx.font=`${wi<4?"700":"500"} ${fs}px Georgia,serif`;
      const tw=ctx.measureText(word.text).width,th=fs*1.2;
      ctx.fillStyle=wc[wi%wc.length];
      let ok=false;
      for(let a=0;a<120&&!ok;a++){const z=zones[a%zones.length],angle=a*2.618,r=(a/120)*0.85;const x=z[0]+Math.cos(angle)*z[2]*r-tw/2,y=z[1]+Math.sin(angle)*z[3]*r+th/2;if(![[x,y-th],[x+tw,y-th],[x,y],[x+tw,y],[x+tw/2,y-th/2]].every(([px,py])=>isIn(px,py)))continue;if(placed.some(p=>!(x>p.x+p.w||x+tw<p.x||y-th>p.y+p.h||y<p.y)))continue;ctx.fillText(word.text,x,y);placed.push({x,y:y-th,w:tw,h:th});ok=true;}
    });
    ctx.strokeStyle=`${C.fire}44`;ctx.lineWidth=1;
    ctx.beginPath();ctx.roundRect(W*0.38,H*0.36,W*0.24,H*0.54,W*0.04);ctx.stroke();
    ctx.beginPath();ctx.arc(W*0.5,H*0.345,W*0.155,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(W*0.385,H*0.875,W*0.105,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(W*0.615,H*0.875,W*0.105,0,Math.PI*2);ctx.stroke();
  },[words]);
  return(
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:10,padding:"16px 0"}}>
      <canvas ref={canvasRef} width={240} height={300} style={{borderRadius:4,border:`1px solid ${C.border}`}}/>
      <div style={{fontSize:9,color:C.mutedText,letterSpacing:"0.25em",textTransform:"uppercase",fontFamily:"Georgia,serif"}}>The Group Brain</div>
    </div>
  );
}

const SH = {fontSize:28,fontWeight:400,letterSpacing:"-0.02em",color:C.cream,margin:"0 0 6px",fontFamily:"'Georgia',serif"};
const IS  = {background:C.wood1,border:`1px solid ${C.border}`,color:C.cream,padding:"13px 16px",fontSize:14,fontFamily:"'Georgia',serif",width:"100%",outline:"none",boxSizing:"border-box",marginBottom:12,borderRadius:2};

// ─── APP ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [apiKey,setApiKey]         = useState(()=>loadApiKey());
  const [apiKeyInput,setApiKeyInput] = useState("");
  const [apiErr,setApiErr]         = useState("");
  const [username,setUsername]     = useState("");
  const [nameInput,setNameInput]   = useState("");
  const [page,setPage]             = useState("home");
  const [mood,setMood]             = useState("");
  const [genre,setGenre]           = useState("");
  const [movieInput,setMovieInput] = useState("");
  const [movieTitle,setMovieTitle] = useState("");
  const [loading,setLoading]       = useState(false);
  const [trivia,setTrivia]         = useState([]);
  const [prompts,setPrompts]       = useState([]);
  const [loopholes,setLoopholes]   = useState([]);
  const [activeTab,setActiveTab]   = useState("trivia");
  const [comments,setComments]     = useState([]);
  const [commentInput,setCommentInput] = useState("");
  const [posting,setPosting]       = useState(false);
  const [films,setFilms]           = useState(()=>loadFilms());
  const [watchlist,setWatchlist]   = useState(()=>loadWatchlist());
  const [dna,setDna]               = useState(()=>loadDNA());
  const [dnaLoading,setDnaLoading] = useState(false);
  const [reviews,setReviews]       = useState([]);
  const [myReview,setMyReview]     = useState({q1:"",q2:"",q3:"",rating:null});
  const [reviewDone,setReviewDone] = useState(false);
  const [wordCloudWords,setWordCloudWords] = useState([]);
  const [wcLoading,setWcLoading]   = useState(false);
  const [consensusReaction,setConsensusReaction] = useState("");
  const [consensusLoading,setConsensusLoading]   = useState(false);
  const commentEndRef = useRef(null);

  useEffect(()=>{commentEndRef.current?.scrollIntoView({behavior:"smooth"});},[comments]);

  const movieKey    = movieTitle.toLowerCase().replace(/[^a-z0-9]+/g,"-");
  const earnedBadges= BADGES.filter(b=>b.cond(films));
  const QUESTIONS   = getQuestions(username);
  const currentFilm = films.find(f=>f.title===movieTitle)||{};
  const allRatings  = currentFilm.ratings||{};
  const ratingVals  = Object.values(allRatings);
  const avgRating   = ratingVals.length?(ratingVals.reduce((a,b)=>a+b,0)/ratingVals.length).toFixed(1):null;

  const handleSaveApiKey = () => {
    const k=apiKeyInput.trim();
    if(!k.startsWith("sk-ant-")){setApiErr("Should start with sk-ant-");return;}
    saveApiKey(k);setApiKey(k);setApiKeyInput("");setApiErr("");
  };

  // ── API KEY GATE ──────────────────────────────────────────────────────────
  if(!apiKey) return(
    <div style={{minHeight:"100vh",background:C.bg,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Georgia',serif",position:"relative",overflow:"hidden"}}>
      <CabinBg/>
      <div style={{position:"relative",zIndex:1,width:"100%",maxWidth:400,padding:"0 32px",textAlign:"center"}}>
        <StoneFireplace compact/>
        <div style={{marginTop:32}}>
          <h1 style={{fontSize:44,fontWeight:400,letterSpacing:"-0.03em",margin:"0 0 6px",color:C.cream,fontFamily:"Georgia,serif"}}>Screening<span style={{color:C.fire}}>Room</span></h1>
          <p style={{color:C.mutedText,fontSize:12,marginBottom:8,fontStyle:"italic",letterSpacing:"0.05em"}}>One-time setup</p>
          <p style={{color:C.mutedText,fontSize:11,marginBottom:28,letterSpacing:"0.03em"}}>Enter your Anthropic API key. Stored only on your device.</p>
          <input value={apiKeyInput} onChange={e=>setApiKeyInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleSaveApiKey()} placeholder="sk-ant-..." type="password" style={IS} autoFocus/>
          {apiErr&&<div style={{color:"#ff6a6a",fontSize:12,marginBottom:10,fontStyle:"italic"}}>{apiErr}</div>}
          <PBtn enabled={!!apiKeyInput.trim()} onClick={handleSaveApiKey}>Enter →</PBtn>
          <p style={{color:C.mutedText,fontSize:10,marginTop:16,letterSpacing:"0.05em"}}>Get yours at console.anthropic.com</p>
        </div>
      </div>
    </div>
  );

  // ── USERNAME GATE ─────────────────────────────────────────────────────────
  if(!username) return(
    <div style={{minHeight:"100vh",background:C.bg,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Georgia',serif",position:"relative",overflow:"hidden"}}>
      <CabinBg/>
      <div style={{position:"relative",zIndex:1,width:"100%",maxWidth:380,padding:"0 32px",textAlign:"center"}}>
        <StoneFireplace compact/>
        <div style={{marginTop:28}}>
          <h1 style={{fontSize:48,fontWeight:400,letterSpacing:"-0.04em",margin:"0 0 6px",color:C.cream,fontFamily:"Georgia,serif"}}>Screening<span style={{color:C.fire}}>Room</span></h1>
          <p style={{color:C.mutedText,fontSize:13,marginBottom:36,fontStyle:"italic",letterSpacing:"0.03em"}}>The fire's on. Settle in.</p>
          <input value={nameInput} onChange={e=>setNameInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&nameInput.trim()&&setUsername(nameInput.trim())} placeholder="Who are you?" style={IS} autoFocus/>
          <PBtn enabled={!!nameInput.trim()} onClick={()=>nameInput.trim()&&setUsername(nameInput.trim())}>Take a seat →</PBtn>
        </div>
      </div>
    </div>
  );

  // ── HANDLERS ─────────────────────────────────────────────────────────────
  const handleAnalyze = async () => {
    const title=movieInput.trim();if(!title)return;
    setMovieTitle(title);setLoading(true);setPage("film");
    setTrivia([]);setPrompts([]);setLoopholes([]);setComments([]);
    setReviews([]);setWordCloudWords([]);setReviewDone(false);
    setMyReview({q1:"",q2:"",q3:"",rating:null});setConsensusReaction("");setActiveTab("trivia");
    const key=title.toLowerCase().replace(/[^a-z0-9]+/g,"-");
    setComments(loadComments(key));
    const rvs=loadReviews(key);setReviews(rvs);
    const mine=rvs.find(r=>r.username===username);
    if(mine){setMyReview(mine);setReviewDone(true);}
    if(rvs.length>=2)generateWordCloud(rvs,title);
    const allFilms=loadFilms();
    if(!allFilms.find(f=>f.title===title)){const updated=[...allFilms,{title,addedAt:new Date().toISOString(),ratings:{}}];saveFilms(updated);setFilms(updated);}
    try{const raw=await fetchMovieData(apiKey,title);const p=JSON.parse(raw.replace(/```json|```/g,"").trim());setTrivia(p.trivia||[]);setPrompts(p.prompts||[]);setLoopholes(p.loopholes||[]);}
    catch(e){setTrivia([`Couldn't load — ${e.message||"check API key."}`]);}
    setLoading(false);
  };

  const handleSubmitReview = async () => {
    if(!myReview.q1.trim()||!myReview.rating)return;
    const review={...myReview,username,time:new Date().toISOString()};
    const updated=upsertReview(movieKey,review);setReviews(updated);setReviewDone(true);
    const allFilms=loadFilms();const idx=allFilms.findIndex(f=>f.title===movieTitle);
    if(idx>=0){allFilms[idx].ratings={...(allFilms[idx].ratings||{}),[username]:myReview.rating};saveFilms(allFilms);setFilms(allFilms);}
    if(updated.length>=2){
      generateWordCloud(updated,movieTitle);
      const rMap={};updated.forEach(r=>{if(r.rating)rMap[r.username]=r.rating;});
      if(Object.keys(rMap).length>=2&&!consensusReaction){setConsensusLoading(true);try{const rx=await fetchConsensusReaction(apiKey,movieTitle,rMap);setConsensusReaction(rx);}catch{}setConsensusLoading(false);}
    }
  };

  const generateWordCloud = async(rvs,title)=>{
    if(wcLoading||wordCloudWords.length)return;setWcLoading(true);
    try{const raw=await fetchWordCloudData(apiKey,title||movieTitle,rvs);const p=JSON.parse(raw.replace(/```json|```/g,"").trim());setWordCloudWords(p.words||[]);}catch{}
    setWcLoading(false);
  };

  const handlePostComment = async()=>{
    const text=commentInput.trim();if(!text||posting)return;
    setPosting(true);setCommentInput("");
    const comment={user:username,text,time:new Date().toISOString(),type:"human"};
    let updated=appendComment(movieKey,comment);setComments(updated);
    if(Math.random()<0.65){try{const ct=await fetchCriticResponse(apiKey,movieTitle,updated,text,username,films);const cc={user:"The Critic",text:ct,time:new Date().toISOString(),type:"critic"};updated=appendComment(movieKey,cc);setComments(updated);}catch{}}
    setPosting(false);
  };

  const handleGenerateDNA = async()=>{
    if(films.length<3)return;setDnaLoading(true);
    try{const raw=await fetchFilmDNA(apiKey,films);const p=JSON.parse(raw.replace(/```json|```/g,"").trim());ls.set("sr:dna",p);setDna(p);}catch{}
    setDnaLoading(false);
  };

  // ─── RENDER ───────────────────────────────────────────────────────────────
  return(
    <div style={{minHeight:"100vh",background:C.bg,color:C.cream,fontFamily:"'Georgia',serif",position:"relative"}}>
      <CabinBg/>
      <div style={{position:"relative",zIndex:1,maxWidth:780,margin:"0 auto",padding:"32px 24px 100px"}}>

        {/* NAV */}
        <nav style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:44,borderBottom:`1px solid ${C.border}`,paddingBottom:20,flexWrap:"wrap",gap:12}}>
          <div onClick={()=>setPage("home")} style={{cursor:"pointer"}}>
            <span style={{fontWeight:400,fontSize:24,letterSpacing:"-0.04em",color:C.cream,fontFamily:"Georgia,serif"}}>Screening</span>
            <span style={{fontWeight:400,fontSize:24,letterSpacing:"-0.04em",color:C.fire,fontFamily:"Georgia,serif"}}>Room</span>
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
            {[["passport","Passport"],["recs","Find"],["lookup","Analyze"],["dna","DNA"]].map(([p,l])=>(
              <button key={p} onClick={()=>setPage(p)} style={{background:"none",border:`1px solid ${page===p?C.fire:C.border}`,color:page===p?C.fire:C.mutedText,padding:"6px 14px",borderRadius:2,cursor:"pointer",fontSize:11,fontFamily:"Georgia,serif",letterSpacing:"0.1em",textTransform:"uppercase",transition:"all 0.15s"}}>{l}</button>
            ))}
            <div style={{background:C.wood1,border:`1px solid ${C.border}`,borderRadius:2,padding:"6px 12px",fontSize:11,color:C.dimText,letterSpacing:"0.08em"}}>{username}</div>
            <button onClick={()=>{saveApiKey("");setApiKey("");}} style={{background:"none",border:`1px solid ${C.border}`,color:C.mutedText,padding:"6px 10px",borderRadius:2,cursor:"pointer",fontSize:10,fontFamily:"inherit"}} title="Change API key">🔑</button>
          </div>
        </nav>

        {/* HOME */}
        {page==="home"&&(
          <div>
            <div style={{textAlign:"center",marginBottom:48}}>
              <StoneFireplace/>
              <div style={{marginTop:28}}>
                <h2 style={{...SH,fontSize:32}}>Evening, {username}.</h2>
                <p style={{color:C.mutedText,fontSize:13,fontStyle:"italic",letterSpacing:"0.03em",marginTop:4}}>
                  {films.length===0?"Nothing in the log yet. What are we watching tonight?":`${films.length} film${films.length!==1?"s":""} in the log · ${earnedBadges.length} of ${BADGES.length} badges`}
                </p>
              </div>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:36}}>
              <HCard onClick={()=>setPage("recs")}     accent={C.fire}       icon="🎲" title="Find a Film"   sub="Mood-matched picks"/>
              <HCard onClick={()=>setPage("lookup")}   accent="#6aacff"      icon="🔬" title="Analyze a Film" sub="AI breakdown + reviews"/>
              <HCard onClick={()=>setPage("passport")} accent="#e8a0d4"      icon="🎫" title="Film Passport"  sub={`${earnedBadges.length} of ${BADGES.length} badges earned`}/>
              {films.length>=3
                ?<HCard onClick={()=>setPage("dna")} accent="#a8ff9d" icon="🧬" title="Film DNA" sub="Your shared taste profile"/>
                :<div style={{background:C.wood1,border:`1px solid ${C.border}`,borderTop:`2px solid ${C.wood3}`,padding:"22px 20px",opacity:0.35}}>
                  <div style={{fontSize:26,marginBottom:8}}>🧬</div>
                  <div style={{fontSize:14,color:C.dimText,marginBottom:4,fontFamily:"Georgia,serif"}}>Film DNA</div>
                  <div style={{fontSize:10,color:C.mutedText,letterSpacing:"0.05em",textTransform:"uppercase"}}>Unlocks after 3 films ({films.length}/3)</div>
                </div>
              }
            </div>
            {watchlist.length>0&&(
              <div>
                <SL>Watchlist</SL>
                <div style={{display:"grid",gap:6}}>
                  {watchlist.slice(0,5).map(t=>(
                    <div key={t} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 16px",background:C.wood1,border:`1px solid ${C.border}`}}>
                      <span style={{color:C.parchment,fontSize:14,fontFamily:"Georgia,serif"}}>{t}</span>
                      <GhostBtn onClick={()=>{setMovieInput(t);setPage("lookup");}}>Analyze →</GhostBtn>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* RECS */}
        {page==="recs"&&(
          <div>
            <Bk onClick={()=>setPage("home")}/>
            <h2 style={SH}>What's the vibe tonight?</h2>
            <div style={{marginBottom:22}}>
              <SL>Mood</SL>
              <div style={{display:"flex",flexWrap:"wrap",gap:8}}>{MOODS.map(m=><Pl key={m} active={mood===m} onClick={()=>setMood(m)}>{m}</Pl>)}</div>
            </div>
            <div style={{marginBottom:28}}>
              <SL>Genre</SL>
              <div style={{display:"flex",flexWrap:"wrap",gap:8}}>{GENRES.map(g=><Pl key={g} active={genre===g} onClick={()=>setGenre(g)}>{g}</Pl>)}</div>
            </div>
            {mood&&genre&&(
              <div>
                <SL>Tonight's picks</SL>
                <div style={{display:"grid",gap:8}}>
                  {getRecs(mood,genre).map((r,i)=>(
                    <div key={r} style={{display:"flex",alignItems:"center",gap:14,padding:"14px 18px",background:C.wood1,border:`1px solid ${C.border}`}}>
                      <span style={{fontSize:10,color:C.wood3,fontFamily:"monospace",minWidth:16}}>0{i+1}</span>
                      <span style={{color:C.parchment,fontSize:14,flex:1,fontFamily:"Georgia,serif"}}>{r}</span>
                      <GhostBtn onClick={()=>{setWatchlist(addToWatchlist(r));}}>+ List</GhostBtn>
                      <GhostBtn onClick={()=>{setMovieInput(r);setPage("lookup");}}>Analyze →</GhostBtn>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* LOOKUP */}
        {page==="lookup"&&(
          <div>
            <Bk onClick={()=>setPage("home")}/>
            <h2 style={SH}>Enter a film.</h2>
            <p style={{color:C.mutedText,fontSize:13,marginBottom:24,fontStyle:"italic"}}>The Critic will break it down. Specifically.</p>
            <input value={movieInput} onChange={e=>setMovieInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleAnalyze()} placeholder="e.g. No Country for Old Men" style={IS} autoFocus/>
            <PBtn enabled={!!movieInput.trim()} onClick={handleAnalyze}>Analyze →</PBtn>
          </div>
        )}

        {/* FILM */}
        {page==="film"&&(
          <div>
            <Bk onClick={()=>setPage("lookup")}/>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:32,flexWrap:"wrap",gap:12}}>
              <div>
                <h2 style={{...SH,marginBottom:4}}>{movieTitle}</h2>
                <div style={{fontSize:11,color:C.mutedText,letterSpacing:"0.08em"}}>
                  {reviews.length} review{reviews.length!==1?"s":""}{avgRating?` · ★ ${avgRating} avg`:""}
                </div>
              </div>
              <GhostBtn onClick={()=>setWatchlist(addToWatchlist(movieTitle))}>+ Watchlist</GhostBtn>
            </div>
            {loading&&<Loader/>}
            {!loading&&(
              <>
                <div style={{display:"flex",gap:0,marginBottom:28,borderBottom:`1px solid ${C.border}`,overflowX:"auto"}}>
                  {[["trivia","Trivia"],["critique","Critique"],["loopholes","Loopholes"],["review","Review"],["discuss","Discuss"]].map(([tab,label])=>(
                    <button key={tab} onClick={()=>setActiveTab(tab)} style={{background:"none",border:"none",borderBottom:`2px solid ${activeTab===tab?C.fire:"transparent"}`,color:activeTab===tab?C.cream:C.mutedText,cursor:"pointer",fontSize:11,padding:"8px 16px 12px",fontFamily:"Georgia,serif",whiteSpace:"nowrap",transition:"all 0.15s",letterSpacing:"0.08em",textTransform:"uppercase"}}>{label}</button>
                  ))}
                </div>
                {activeTab==="trivia"   &&<Cards items={trivia}    accent="#6aacff"/>}
                {activeTab==="critique" &&<Cards items={prompts}   accent={C.fire}/>}
                {activeTab==="loopholes"&&<Cards items={loopholes} accent={C.rugRed||"#aa2222"}/>}

                {activeTab==="review"&&(
                  <div>
                    {reviews.length>0&&(
                      <div style={{marginBottom:28}}>
                        <SL>What the room said</SL>
                        <div style={{display:"grid",gap:14}}>
                          {reviews.map((r,i)=>(
                            <div key={i} style={{background:C.wood1,border:`1px solid ${C.border}`,borderLeft:`2px solid ${r.username===username?C.fire:"#6aacff"}`,padding:"18px 22px"}}>
                              <div style={{display:"flex",justifyContent:"space-between",marginBottom:12}}>
                                <span style={{fontSize:10,fontWeight:600,color:r.username===username?C.fire:"#6aacff",letterSpacing:"0.15em",textTransform:"uppercase"}}>{r.username}</span>
                                {r.rating&&<span style={{fontSize:18,fontWeight:600,color:C.stringLight,fontFamily:"Georgia,serif"}}>{r.rating}<span style={{fontSize:11,color:C.mutedText}}>/10</span></span>}
                              </div>
                              {getQuestions(r.username).map(({id,label})=>r[id]&&(
                                <div key={id} style={{marginBottom:12}}>
                                  <div style={{fontSize:9,color:C.mutedText,letterSpacing:"0.15em",marginBottom:4,fontStyle:"italic"}}>{label}</div>
                                  <div style={{fontSize:14,color:C.parchment,lineHeight:1.75,fontFamily:"Georgia,serif"}}>{r[id]}</div>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                        {ratingVals.length>=2&&(
                          <div style={{marginTop:14,padding:"18px 22px",background:C.wood2,border:`1px solid ${C.border}`,borderLeft:`2px solid ${C.stringLight}`}}>
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:10,marginBottom:10}}>
                              <SL>Consensus</SL>
                              <div style={{display:"flex",gap:16,alignItems:"baseline",flexWrap:"wrap"}}>
                                {Object.entries(allRatings).map(([u,r])=>(
                                  <span key={u} style={{fontSize:11,color:C.dimText,fontFamily:"Georgia,serif"}}>{u}: <span style={{color:C.stringLight,fontWeight:600}}>{r}</span></span>
                                ))}
                                <span style={{fontSize:24,fontWeight:400,color:C.stringLight,fontFamily:"Georgia,serif"}}>avg {avgRating}</span>
                              </div>
                            </div>
                            {consensusLoading&&<div style={{fontSize:12,color:C.fire,fontStyle:"italic"}}>The Critic is running the numbers...</div>}
                            {consensusReaction&&<div style={{fontSize:13,color:"#f5c89a",fontStyle:"italic",lineHeight:1.8,borderTop:`1px solid ${C.border}`,paddingTop:12,marginTop:8}}>⚡ {consensusReaction}</div>}
                          </div>
                        )}
                        {reviews.length>=2&&(
                          <div style={{marginTop:16,padding:"20px 22px",background:C.wood1,border:`1px solid ${C.border}`}}>
                            <SL>The Group Brain</SL>
                            <div style={{fontSize:11,color:C.mutedText,marginBottom:10,fontStyle:"italic"}}>Extracted from everyone's reviews.</div>
                            {wcLoading&&<Loader/>}
                            {!wcLoading&&wordCloudWords.length>0&&<PenisWordCloud words={wordCloudWords}/>}
                          </div>
                        )}
                      </div>
                    )}
                    {!reviewDone?(
                      <div style={{background:C.wood1,border:`1px solid ${C.border}`,borderLeft:`2px solid ${C.fire}`,padding:"22px"}}>
                        <SL>Your Review</SL>
                        <div style={{marginTop:16,display:"grid",gap:18}}>
                          {QUESTIONS.map(({id,label})=>(
                            <div key={id}>
                              <div style={{fontSize:13,color:C.parchment,marginBottom:8,fontFamily:"Georgia,serif",fontStyle:"italic"}}>{label}</div>
                              <textarea value={myReview[id]||""} onChange={e=>setMyReview(r=>({...r,[id]:e.target.value}))} rows={3} placeholder="..." style={{...IS,resize:"vertical",lineHeight:1.7,marginBottom:0}}/>
                            </div>
                          ))}
                          <div>
                            <div style={{fontSize:11,color:C.parchment,marginBottom:10,letterSpacing:"0.1em",textTransform:"uppercase"}}>Rating</div>
                            <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                              {[1,2,3,4,5,6,7,8,9,10].map(n=>(
                                <button key={n} onClick={()=>setMyReview(r=>({...r,rating:n}))} style={{width:44,height:44,background:myReview.rating===n?C.fire:C.wood2,border:`1px solid ${myReview.rating===n?C.fire:C.border}`,color:myReview.rating===n?"#080401":C.dimText,fontSize:15,fontWeight:600,cursor:"pointer",borderRadius:2,fontFamily:"Georgia,serif",transition:"all 0.12s"}}>{n}</button>
                              ))}
                            </div>
                          </div>
                          <PBtn enabled={!!myReview.q1.trim()&&!!myReview.rating} onClick={handleSubmitReview}>Submit Review →</PBtn>
                        </div>
                      </div>
                    ):(
                      <div style={{padding:"14px 20px",background:C.wood2,border:`1px solid ${C.border}`,fontSize:12,color:C.dimText,fontStyle:"italic",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                        <span>✓ Your review is in. {reviews.length>=2?"The group brain is active.":"Waiting for more reviews."}</span>
                        <GhostBtn onClick={()=>setReviewDone(false)}>Edit</GhostBtn>
                      </div>
                    )}
                  </div>
                )}

                {activeTab==="discuss"&&(
                  <div>
                    <div style={{fontSize:11,color:C.mutedText,marginBottom:16,fontStyle:"italic",letterSpacing:"0.03em"}}>Shared with everyone. The Critic may interrupt.</div>
                    <div style={{background:"#050200",border:`1px solid ${C.border}`,minHeight:180,maxHeight:360,overflowY:"auto",padding:"20px",marginBottom:10,display:"flex",flexDirection:"column",gap:16}}>
                      {comments.length===0&&<div style={{color:C.border,fontSize:13,textAlign:"center",paddingTop:40,fontStyle:"italic",fontFamily:"Georgia,serif"}}>Nothing yet. Say something.</div>}
                      {comments.map((c,i)=>(
                        <div key={i}>
                          <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:4}}>
                            <span style={{fontSize:10,fontWeight:600,letterSpacing:"0.12em",textTransform:"uppercase",color:c.type==="critic"?C.fire:c.user===username?"#6aacff":C.dimText}}>{c.type==="critic"?"⚡ The Critic":c.user}</span>
                            <span style={{fontSize:10,color:C.mutedText}}>{new Date(c.time).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</span>
                          </div>
                          <div style={{fontSize:14,lineHeight:1.8,color:c.type==="critic"?"#f5c89a":C.parchment,fontStyle:c.type==="critic"?"italic":"normal",fontFamily:"Georgia,serif"}}>{c.text}</div>
                        </div>
                      ))}
                      {posting&&<div style={{color:C.fire,fontSize:12,fontStyle:"italic",fontFamily:"Georgia,serif"}}>The Critic is thinking...</div>}
                      <div ref={commentEndRef}/>
                    </div>
                    <div style={{display:"flex",gap:8}}>
                      <input value={commentInput} onChange={e=>setCommentInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&handlePostComment()} placeholder={`${username}: say something...`} style={{...IS,marginBottom:0,flex:1}} disabled={posting}/>
                      <button onClick={handlePostComment} disabled={!commentInput.trim()||posting} style={{background:commentInput.trim()&&!posting?C.fire:C.wood2,color:commentInput.trim()&&!posting?"#080401":C.mutedText,border:"none",padding:"0 20px",cursor:"pointer",fontFamily:"Georgia,serif",fontSize:11,fontWeight:600,borderRadius:2,transition:"all 0.15s",letterSpacing:"0.08em",textTransform:"uppercase"}}>Post</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* PASSPORT */}
        {page==="passport"&&(
          <div>
            <Bk onClick={()=>setPage("home")}/>
            {/* Passport header — keeps its pastel world, deliberately clashes */}
            <div style={{background:"linear-gradient(135deg,#fff0f8,#f0f0ff,#fff8f0)",borderRadius:16,padding:"32px 28px",marginBottom:32,textAlign:"center",border:"3px solid #f0d8ff",boxShadow:"0 8px 40px #cc88ff22"}}>
              <div style={{fontSize:40,marginBottom:6}}>🎫</div>
              <div style={{fontSize:30,fontWeight:700,color:"#c840aa",letterSpacing:"-0.02em",fontFamily:"Arial Rounded MT Bold,Arial,sans-serif"}}>Film Passport</div>
              <div style={{fontSize:12,color:"#c888cc",marginTop:6,letterSpacing:"0.05em"}}>{films.length} film{films.length!==1?"s":""} stamped · {earnedBadges.length} of {BADGES.length} badges</div>
            </div>

            {/* BADGES — kawaii, weird, out of place, and we love it */}
            <div style={{background:"linear-gradient(135deg,#fef8ff,#fff4fe)",borderRadius:12,padding:"28px",marginBottom:24,border:"2px solid #f0ccff"}}>
              <div style={{fontSize:11,fontWeight:700,color:"#aa44cc",marginBottom:24,textAlign:"center",letterSpacing:"0.2em",fontFamily:"Arial Rounded MT Bold,Arial,sans-serif"}}>✨ BADGES ✨</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:20}}>
                {BADGES.map(b=>(
                  <div key={b.id} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
                    <KawaiiStamp badge={b} earned={earnedBadges.some(e=>e.id===b.id)} size={80}/>
                    <div style={{fontSize:8,color:earnedBadges.some(e=>e.id===b.id)?"#cc44aa":"#ccc",fontWeight:700,textAlign:"center",letterSpacing:"0.1em",textTransform:"uppercase",fontFamily:"Arial Rounded MT Bold,Arial,sans-serif"}}>{b.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Film log */}
            {films.length>0&&(
              <div style={{background:"linear-gradient(135deg,#f0fff8,#f8fff4)",borderRadius:12,padding:"22px 24px",border:"2px solid #c8f0d8"}}>
                <div style={{fontSize:10,fontWeight:700,color:"#2a8a5a",marginBottom:18,textAlign:"center",letterSpacing:"0.2em",textTransform:"uppercase"}}>Films Watched</div>
                <div style={{display:"grid",gap:8}}>
                  {films.map(f=>{const v=Object.values(f.ratings||{});const a=v.length?(v.reduce((x,y)=>x+y,0)/v.length).toFixed(1):null;return(
                    <div key={f.title} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 16px",background:"#f0fff8",borderRadius:6,border:"1px solid #c8f0d8"}}>
                      <span style={{fontSize:14}}>🎞️</span>
                      <span style={{fontSize:13,color:"#2a5a3a",fontFamily:"Georgia,serif",flex:1}}>{f.title}</span>
                      {a&&<span style={{fontSize:11,background:"#c8ffd8",color:"#2a6a3a",padding:"2px 10px",borderRadius:999,fontWeight:700}}>★ {a}</span>}
                      <GhostBtn onClick={()=>{setMovieInput(f.title);setPage("lookup");}}>→</GhostBtn>
                    </div>
                  );})}
                </div>
              </div>
            )}
            {films.length===0&&<div style={{textAlign:"center",padding:"48px",color:C.mutedText,fontStyle:"italic",fontFamily:"Georgia,serif"}}>Analyze your first film to start collecting stamps.</div>}
          </div>
        )}

        {/* DNA */}
        {page==="dna"&&(
          <div>
            <Bk onClick={()=>setPage("home")}/>
            <h2 style={SH}>🧬 Film DNA</h2>
            <p style={{color:C.mutedText,fontSize:13,marginBottom:28,fontStyle:"italic"}}>What does your shared taste actually say about you?</p>
            {!dna&&!dnaLoading&&<PBtn enabled={films.length>=3} onClick={handleGenerateDNA}>Generate Our Film DNA →</PBtn>}
            {dnaLoading&&<Loader/>}
            {dna&&(
              <div>
                <div style={{background:C.wood1,border:`1px solid ${C.border}`,borderLeft:"2px solid #a8ff9d",padding:"32px",marginBottom:14}}>
                  <div style={{fontSize:24,fontWeight:400,color:"#a8ff9d",letterSpacing:"-0.02em",marginBottom:24,fontFamily:"Georgia,serif"}}>{dna.headline}</div>
                  <div style={{marginBottom:16}}><SL>Obsessions</SL><div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:8}}>{(dna.obsessions||[]).map(o=><span key={o} style={{background:"#162210",border:"1px solid #2a4018",color:"#a8e89d",fontSize:12,padding:"5px 14px",borderRadius:2,fontFamily:"Georgia,serif"}}>{o}</span>)}</div></div>
                  <div style={{marginBottom:16}}><SL>Blind Spot</SL><div style={{fontSize:14,color:C.parchment,fontStyle:"italic",marginTop:8,fontFamily:"Georgia,serif",lineHeight:1.7}}>{dna.blindspot}</div></div>
                  <div style={{borderTop:`1px solid ${C.border}`,paddingTop:16}}><SL>The Critic's Verdict</SL><div style={{fontSize:14,color:"#f5c89a",fontStyle:"italic",lineHeight:1.8,marginTop:8,fontFamily:"Georgia,serif"}}>{dna.verdict}</div></div>
                </div>
                <PBtn enabled={true} onClick={handleGenerateDNA}>Regenerate →</PBtn>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
