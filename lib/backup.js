const fs=require('node:fs');
const path=require('node:path');
const {withTransaction}=require('./pos-service');
const {logActivity}=require('./auth');

const tables=['roles','users','categories','products','inventory','stock_movements','customers','discounts',
  'orders','order_items','payments','refunds','expenses','settings','activity_logs'];

function snapshot(db,user){
  return withTransaction(db,()=>{
    logActivity(db,user,'backup_database','database','Ekspor JSON');
    const data={};
    for(const t of tables)data[t]=db.prepare('SELECT * FROM '+t).all();
    return {exported_at:new Date().toISOString(),versi:2,data};
  });
}
function backup(db,dir){
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,'backup-kantin-'+Date.now()+'.json');
  const data=snapshot(db,null);
  fs.writeFileSync(file+'.tmp',JSON.stringify(data),{flag:'wx',mode:0o600});
  fs.renameSync(file+'.tmp',file);
  return file;
}
module.exports={tables,snapshot,backup};
if(require.main===module){
  const {DatabaseSync}=require('node:sqlite');
  const file=process.env.DB_PATH||path.join(__dirname,'../data/kantin.db');
  if(!fs.existsSync(file))throw Error('Basis data tidak ditemukan.');
  const db=new DatabaseSync(file);
  try{
    db.exec('PRAGMA busy_timeout=5000');
    console.log(backup(db,process.env.BACKUP_DIR||path.join(__dirname,'../backups')));
  }finally{db.close()}
}
