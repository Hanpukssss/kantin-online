const field=id=>document.getElementById(id);
let methods=[],locked=false;
const money=formatRupiah;
async function recent(){
  const {data}=await apiJson('/api/orders?limit=12');
  field('recent').innerHTML=data.map(o=>`<button data-code="${escHtml(o.nomor_transaksi)}">${escHtml(o.nomor_transaksi)} · ${labelStatusBayar(o.status_pembayaran).text}</button>`).join('');
}
async function lookup(code){
  if(locked)return;
  field('payment').replaceChildren();
  field('posError').textContent='';
  try{
    const [order,info]=await Promise.all([apiJson('/api/orders/'+encodeURIComponent(code.trim())),apiJson('/api/info')]);
    methods=info.metode;
    openPayment(order);
  }catch(e){field('posError').textContent=e.message+' Periksa kode dan cari ulang.'}
}
function openPayment(o){
  field('code').value=o.nomor_transaksi;
  field('posError').textContent='';
  if(!methods.length)methods=info?.metode||[];
  const pending=o.status_pembayaran==='pending'&&!o.rekonsiliasi;
  field('payment').innerHTML=`<h3>${escHtml(o.nomor_transaksi)} · ${escHtml(o.nama_pembeli)} · ${labelStatusBayar(o.status_pembayaran).text}</h3>
    ${o.items.map(i=>i.jumlah+' × '+escHtml(i.nama)+' · '+money(i.total_item)).join('<br>')}
    <p>Subtotal ${money(o.subtotal)} · Diskon ${money(o.diskon)} · Pajak ${money(o.pajak)} · Layanan ${money(o.biaya_layanan)}</p>
    <h3>Total ${money(o.total)}</h3>
    ${o.rekonsiliasi?'Hubungi pemilik untuk rekonsiliasi.':''}
    ${o.status_pembayaran==='expired'?'Reservasi berakhir. Buat pesanan baru.':''}
    ${o.dibayar?`Antrean #${o.nomor_antrean} · <a target="_blank" href="/struk.html?id=${o.id}">Cetak ulang</a>`:''}
    ${pending?`<p>Bayar sebelum ${formatTanggal(o.batas)}</p>
    <form id="payForm">
    ${o.diskon?`<label>Verifikasi mahasiswa<select id="discount" required><option value="">Periksa bukti</option><option value="valid">Valid</option><option value="tolak">Ditolak · ${money(o.normal)}</option></select></label>`:''}
    <label>Metode<select id="method">${methods.map(m=>'<option>'+escHtml(m)+'</option>').join('')}</select></label>
    <label id="cashBox">Uang diterima<input id="cash" type="number" min="0"></label>
    <div id="digital"><label>Referensi terverifikasi<input id="reference"></label><label>Biaya pembayaran<input id="fee" type="number" min="0" value="0"></label></div>
    <strong id="preview"></strong><p><button>Konfirmasi dana diterima</button></p></form>
    <button id="fail" class="btn-sekunder">Catat pembayaran gagal</button>
    <button id="void" class="btn-bahaya">Batalkan</button>`:''}`;
  field('lookup').scrollIntoView();
  recent().catch(()=>field('posError').textContent='Daftar belum diperbarui. Cari kode ulang.');
  if(!pending)return;
  const value=id=>field(id)?.value;
  const total=()=>value('discount')==='tolak'?o.normal:o.total;
  function preview(){
    const cash=value('method')==='tunai';
    field('digital').hidden=cash;
    field('cashBox').hidden=!cash;
    field('reference').required=!cash;
    field('cash').required=cash;
    const diff=+value('cash')-total();
    field('preview').textContent=money(total())+' · '+value('method')+(cash?' · '+(diff<0?'Kurang ':'Kembalian ')+money(Math.abs(diff)):'');
  }
  preview();
  field('payForm').oninput=preview;
  field('payForm').onsubmit=e=>{
    e.preventDefault();
    if(value('method')==='tunai'&&+value('cash')<total()){field('posError').textContent='Uang tunai kurang.';return}
    if(!confirm((value('discount')==='tolak'?'Pembeli menyetujui total baru? ':'')+field('preview').textContent+' · Dana sudah diterima?'))return;
    act('/api/payments/'+o.id+'/verify',{approved:true,metode:value('method'),total:total(),uang_diterima:+value('cash'),referensi:value('reference'),biaya:+value('fee'),diskon:value('discount'),setuju:true});
  };
  field('fail').onclick=()=>act('/api/payments/'+o.id+'/verify',{approved:false,metode:value('method')});
  field('void').onclick=()=>{
    const alasan=prompt('Alasan pembatalan');
    if(alasan)act('/api/orders/'+o.id+'/cancel',{alasan});
  };
}
async function act(url,body){
  if(locked)return;
  locked=true;
  try{
    const order=await apiJson(url,{method:'POST',body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
    openPayment(order);
    if(body.approved===false)field('posError').textContent='Percobaan pembayaran gagal sudah dicatat. Reservasi masih aktif.';
    await loadShop();
  }catch(e){
    field('posError').textContent=(e.status?e.message:'Hasil belum diketahui.')+' Cari kode yang sama sebelum mengulang. Hubungi pemilik jika dana sudah diterima dan hasil belum jelas.';
    field('payment').replaceChildren();
  }finally{locked=false}
}
field('recent').onclick=e=>{if(e.target.dataset.code)lookup(e.target.dataset.code)};
field('lookup').onsubmit=e=>{e.preventDefault();lookup(field('code').value)};
initAppShell({pageTitle:'Kasir',activeKey:'pos'}).then(async ctx=>{
  if(!ctx)return;
  methods=ctx.info.metode;
  if(location.hash)await lookup(location.hash.slice(1));
  await recent();
}).catch(()=>field('posError').textContent='Periksa koneksi dan muat ulang kasir.');
