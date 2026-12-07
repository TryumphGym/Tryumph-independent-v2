export type LaunchReadinessSummary={
 total:number;reviewed:number;implemented:number;hosted:number;releaseReady:number;
 blockedImplementation:number;blockedRelease:number;
 areas:{name:string;total:number;reviewed:number;implemented:number;hosted:number}[];
};
/** Parse only the generated count summary, never raw internal notes or row-level evidence. */
export function parseLaunchReadiness(markdown:string):LaunchReadinessSummary|null{
 const header=markdown.match(/\*\*Reviewed rows: (\d+)\/(\d+)\. Documented implementation: (\d+)\/(\d+) \([\d.]+%\)\. Hosted acceptance: (\d+)\/(\d+) \([\d.]+%\)\. Release-ready: (\d+)\/(\d+)\.\*\*/);
 if(!header)return null;
 const [reviewed,total,implemented,buildTotal,hosted,testTotal,releaseReady,releaseTotal]=header.slice(1).map(Number) as [number,number,number,number,number,number,number,number];
 if(![reviewed,total,implemented,buildTotal,hosted,testTotal,releaseReady,releaseTotal].every(Number.isSafeInteger)||total<=0||buildTotal!==total||testTotal!==total||releaseTotal!==total||reviewed>total||implemented>reviewed||hosted>reviewed||releaseReady>total)return null;
 const implementation=markdown.match(/^\| Implementation \| (\d+) \| (\d+) \| (\d+) \| (\d+) \| (\d+) \|$/m);
 const production=markdown.match(/^\| Production \| (\d+) \| (\d+) \| (\d+) \| (\d+) \| (\d+) \|$/m);
 if(!implementation||!production)return null;
 const buildCounts=implementation.slice(1).map(Number),releaseCounts=production.slice(1).map(Number);
 if([...buildCounts,...releaseCounts].some(n=>!Number.isSafeInteger(n))||buildCounts.reduce((a,b)=>a+b,0)!==total||releaseCounts.reduce((a,b)=>a+b,0)!==total||buildCounts[0]!==implemented||releaseCounts[0]!==releaseReady)return null;
 const section=markdown.split("## Progress by product area\n")[1]?.split("\n## ")[0];
 if(!section)return null;
 const areas=section.split("\n").flatMap(line=>{
  const row=line.match(/^\| ([^|]+?) \| (\d+)\/(\d+) \| (\d+)\/(\d+) \| (\d+)\/(\d+) \|$/);
  if(!row)return [];
  const name=row[1]!;
  const [reviewed,total,implemented,buildTotal,hosted,testTotal]=row.slice(2).map(Number) as [number,number,number,number,number,number];
  return [{name,total,reviewed,implemented,hosted,valid:[reviewed,total,implemented,buildTotal,hosted,testTotal].every(Number.isSafeInteger)&&total>0&&total===buildTotal&&total===testTotal&&reviewed<=total&&implemented<=reviewed&&hosted<=reviewed}];
 });
 if(!areas.length||areas.some(row=>!row.valid)||new Set(areas.map(row=>row.name)).size!==areas.length)return null;
 if(areas.reduce((sum,row)=>sum+row.total,0)!==total||areas.reduce((sum,row)=>sum+row.reviewed,0)!==reviewed||areas.reduce((sum,row)=>sum+row.implemented,0)!==implemented||areas.reduce((sum,row)=>sum+row.hosted,0)!==hosted)return null;
 return {total,reviewed,implemented,hosted,releaseReady,blockedImplementation:buildCounts[2]!,blockedRelease:releaseCounts[2]!,areas:areas.map(({name,total,reviewed,implemented,hosted})=>({name,total,reviewed,implemented,hosted}))};
}
