import {DatabaseSync} from 'node:sqlite';

// Lazy prepare, changes and transactional batch match the subset of D1 used by auth.
export function memoryD1(){
  const db=new DatabaseSync(':memory:');
  return {
    close:()=>db.close(),
    prepare(sql){
      const bind=(...args)=>({
        auth:true,
        first:()=>db.prepare(sql).get(...args),
        all:()=>({results:db.prepare(sql).all(...args)}),
        run:()=>/^\s*SELECT/i.test(sql)?{results:db.prepare(sql).all(...args)}:{meta:db.prepare(sql).run(...args)}
      });
      return {...bind(),bind};
    },
    async batch(statements){
      db.exec('BEGIN');
      try{
        const results=statements.map(stmt=>stmt.run());
        db.exec('COMMIT');
        return results;
      }catch(error){db.exec('ROLLBACK');throw error}
    }
  };
}

export const base='https://nemo.test';
export function postAuth(worker,env,action,body={},cookie='',extra={}){
  return worker.fetch(new Request(base+'/api/auth/'+action,{method:'POST',
    headers:{origin:base,'x-nemo-auth':'1','content-type':'application/json',cookie,...extra},
    body:JSON.stringify(body)}),env);
}
export function cookies(response){
  return response.headers.getSetCookie().map(value=>value.split(';')[0]).filter(c=>!c.endsWith('='));
}
