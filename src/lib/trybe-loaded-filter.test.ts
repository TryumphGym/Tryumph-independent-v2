import {expect,it} from "vitest";
import {filterLoadedTrybePosts} from "./trybe-feed";
const posts=[
 {id:"1",text:"A morning walk",author_name:"Alex",kind:"Win"},
 {id:"2",text:"Planning tomorrow",author_name:"Casey",kind:"Goal"},
 {id:"3",text:"Weekly walk",author_name:"Morgan",kind:"Text"},
];
it("matches case-insensitive loaded content, authors and post types in their existing order",()=>{
 expect(filterLoadedTrybePosts(posts," WALK ","all").map(p=>p.id)).toEqual(["1","3"]);
 expect(filterLoadedTrybePosts(posts,"casey","all").map(p=>p.id)).toEqual(["2"]);
 expect(filterLoadedTrybePosts(posts,"walk","win").map(p=>p.id)).toEqual(["1"]);
 expect(filterLoadedTrybePosts(posts,"","goal").map(p=>p.id)).toEqual(["2"]);
 expect(filterLoadedTrybePosts(posts,"","all")).toEqual(posts);
});
it("does not look outside the supplied authorized feed and never changes the input",()=>{
 const authorized=posts.slice(0,1);
 expect(filterLoadedTrybePosts(authorized,"planning","all")).toEqual([]);
 expect(filterLoadedTrybePosts(authorized,"walk","text")).toEqual([]);
 expect(authorized).toEqual([posts[0]]);
});
