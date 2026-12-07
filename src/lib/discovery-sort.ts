type Workout={title:string;minutes:number};
export function sortWorkoutResults<T extends Workout>(items:readonly T[],sort:string):T[]{
 if(sort==="recommended")return [...items];
 return [...items].sort((a,b)=>sort==="short"?a.minutes-b.minutes||a.title.localeCompare(b.title):sort==="long"?b.minutes-a.minutes||a.title.localeCompare(b.title):sort==="name"?a.title.localeCompare(b.title):0);
}
export function compareTrainerRates(a:{name:string;rate:number},b:{name:string;rate:number},sort:"low"|"high"){
 const known=(v:number)=>Number.isFinite(v)&&v>0;
 if(known(a.rate)!==known(b.rate))return known(a.rate)?-1:1;
 return (known(a.rate)?(sort==="low"?a.rate-b.rate:b.rate-a.rate):0)||a.name.localeCompare(b.name);
}
