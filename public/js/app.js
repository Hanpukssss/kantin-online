const el=id=>document.getElementById(id);
const pos=!!el('lookup');
const bucket=pos?'pos':'shop';
const saved=JSON.parse(localStorage.getItem(bucket)||'{}');
let cart=saved.until>Date.now()?saved.cart:[],menu=[],info,category='',busy=false;
let pending=JSON.parse(localStorage.getItem(bucket+'Attempt')||'null');
const form=el('checkout');
const last=localStorage.getItem('lastOrder');
if(!pos && last){
  el('last').hidden=false;
  el('last').href='/struk.html#'+last;
}
const menuPhotos = new Map([
  ['nasi goreng', 'nasi-goreng'], ['mie ayam', 'mie-ayam'],
  ['ayam geprek', 'ayam-geprek'], ['bakso malang', 'bakso-malang'],
  ['es teh', 'es-teh'], ['es jeruk', 'es-jeruk'],
  ['kopi susu', 'kopi-susu'], ['pisang goreng', 'pisang-goreng'],
]);

function menuCard(product) {
  const name = escHtml(product.nama);
  const available = product.stok > 0;
  const photoName = menuPhotos.get(product.nama.trim().toLowerCase());
  const illustration = photoName ? '/img/menu/' + photoName + '.jpg' : '';
  const photo = product.foto || illustration;
  const stockNote = !available ? 'Habis' : pos ? 'Stok ' + product.stok
    : product.stok <= 5 ? 'Tersisa ' + product.stok : '';
  const description = product.deskripsi === product.nama + ' khas Kantin Reyhan' ? '' : product.deskripsi;
  return `<article class="menu-card${available ? '' : ' is-sold-out'}">
    <div class="photo">
      ${photo ? `<img loading="lazy" src="${escHtml(photo)}" alt="" width="440" height="440">` : ''}
      ${!product.foto && illustration ? '<span class="photo-note">Ilustrasi</span>' : ''}
    </div>
    <div class="food">
      <h3>${name}</h3>
      ${description ? '<p>' + escHtml(description) + '</p>' : ''}
      ${product.alergen ? '<small>Bahan / alergen · ' + escHtml(product.alergen) + '</small>' : ''}
      ${stockNote ? '<small class="stock-note">' + stockNote + '</small>' : ''}
      <div class="card-order">
        <strong>${formatRupiah(product.harga)}</strong>
        <button type="button" data-add="${product.id}" aria-label="Tambah ${name}"
          ${!available || pending ? 'disabled' : ''}>${available ? '<span aria-hidden="true">+</span><span class="add-label">Tambah</span>' : 'Habis'}</button>
      </div>
    </div>
  </article>`;
}

function drawMenu(){
  const query=el('search').value.trim().toLowerCase();
  const list=menu.filter(p=>(!category||category===p.kategori)&&p.nama.toLowerCase().includes(query));
  el('notice').textContent=list.length?'':'Menu tidak ditemukan.';
  el('filters').innerHTML=['',...new Set(menu.map(p=>p.kategori))].map(c=>
    `<button aria-pressed="${category===c}" data-cat="${escHtml(c)}">${escHtml(c||'Semua')}</button>`).join('')+
    (!list.length?'<button id="reset">Bersihkan filter</button>':'');
  el('catalog').innerHTML=list.map(menuCard).join('');
  el('catalog').querySelectorAll('img').forEach(img=>{
    const showPlaceholder = () => {
      img.parentElement.querySelector('.photo-note')?.remove();
      img.remove();
    };
    img.addEventListener('error', showPlaceholder, { once: true });
    if(img.complete && !img.naturalWidth) showPlaceholder();
  });
}
function change(id,n){
  if(pending||busy) return;
  const p=menu.find(i=>i.id===id),line=cart.find(i=>i.id===id);
  const jumlah=(line?.jumlah||0)+n;
  if(jumlah>Math.min(p.stok,999)){
    el('notice').textContent='Batas jumlah '+p.nama+' tercapai.';
    return;
  }
  if(jumlah<=0) cart=cart.filter(i=>i.id!==id);
  else if(line) line.jumlah=jumlah;
  else cart.push({...p,jumlah});
  persist(Date.now()+86400000);
  drawCart();
}
function persist(until){
  localStorage.setItem(bucket,JSON.stringify({until,cart:cart.map(({id,jumlah,stok,harga,nama})=>({id,jumlah,stok,harga,nama}))}));
}
function quote(){return hitungRincianBrowser(cart,el('umm').checked,info?.konfigurasi)}
function drawCart(){
  const r=quote(),count=cart.reduce((a,i)=>a+i.jumlah,0);
  el('cart').innerHTML=cart.map(i=>`<div class="line cart-line">
    <div class="cart-line-title"><strong>${escHtml(i.nama)}</strong><b>${formatRupiah(i.harga*i.jumlah)}</b></div>
    <div class="quantity" data-id="${i.id}">
      <button type="button" aria-label="Kurangi ${escHtml(i.nama)}" data-n="-1" ${pending?'disabled':''}>−</button>
      <span>${i.jumlah}</span>
      <button type="button" aria-label="Tambah ${escHtml(i.nama)}" data-n="1" ${pending||i.jumlah>=i.stok?'disabled':''}>+</button>
      <button type="button" class="remove-item" data-n="-999" ${pending?'disabled':''}>Hapus</button>
    </div>
  </div>`).join('') || '<div class="cart-empty"><strong>Keranjang masih kosong</strong><p>Pilih menu untuk mulai pesan.</p></div>';
  if (el('basket-count')) el('basket-count').textContent = count + ' item';
  el('cartBar').hidden=!count;
  el('cartBar').textContent='Keranjang ('+count+') · '+formatRupiah(r.subtotal);
  form.hidden=!count&&!pending;
  const labels = { subtotal: 'Subtotal', diskon: 'Diskon', pajak: 'Pajak', biaya_layanan: 'Biaya layanan', total: 'Total' };
  el('totals').innerHTML=Object.entries(r).filter(([key, value]) => key === 'total' || key === 'subtotal' || value)
    .map(([key, value]) => `<div><span>${labels[key]}</span><b>${key === 'diskon' ? '−' : ''}${formatRupiah(value)}</b></div>`).join('');
  el('instruction').textContent=info.status==='Buka'?'Bayar di kasir dalam '+info.reservasi+' menit. '+(el('umm').checked?'Tunjukkan bukti mahasiswa.':''):info.status+' '+(info.berikut||'');
  for(const input of form.querySelectorAll('input,select,textarea')) input.disabled=!!pending;
  el('submitOrder').textContent=pending?'Coba lagi pesanan yang sama':pos?'Lanjut ke pembayaran':'Buat pesanan';
  el('submitOrder').disabled=busy||(!pending&&(!count||info.status!=='Buka'));
}
async function loadShop(){
  el('retry').hidden=true;
  el('notice').textContent='Memuat menu…';
  try{
    [info,menu]=await Promise.all([apiJson('/api/info'),apiJson('/api/menu')]);
    el('brand').textContent=info.nama_kantin;
    el('location').textContent=[info.alamat_kantin,info.kontak].filter(Boolean).join(' · ');
    el('opening').textContent=info.status+(info.berikut?' · Buka '+info.berikut:'');
    el('opening').dataset.open = String(info.status === 'Buka');
    el('schedule').innerHTML=info.jam.map((h,i)=>['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'][i]+' '+escHtml(h==='-'?'Tutup':h)).join('<br>');
    el('student').hidden=!info.konfigurasi.diskon_mahasiswa_aktif;
    if(el('student').hidden) el('umm').checked=false;
    const differences=[];
    cart=cart.flatMap(i=>{
      const p=menu.find(p=>p.id===i.id);
      if(!p||p.stok<=0){differences.push(i.nama+' tidak tersedia.');return []}
      if(i.harga!==p.harga||p.stok!==i.stok) differences.push(p.nama+' '+formatRupiah(i.harga)+' → '+formatRupiah(p.harga)+', stok '+i.stok+' → '+p.stok+'.');
      return [{...p,jumlah:Math.min(i.jumlah,p.stok)}];
    });
    if(differences.length){
      el('problem').textContent=el('notice').textContent=differences.join(' ')+' Periksa ulang.';
      persist(JSON.parse(localStorage.getItem(bucket)||'{}').until);
    }
    if(pending){
      for(const k of ['nama_pembeli','tipe_pesanan','catatan']) form.elements[k].value=pending[k];
      el('umm').checked=pending.mahasiswa;
    }
    drawMenu();drawCart();
    if(differences.length) el('notice').textContent=differences.join(' ');
    if(pending&&!busy) submit();
  }catch(e){
    el('notice').textContent='Menu gagal dimuat. Periksa koneksi.';
    el('retry').hidden=false;
    el('submitOrder').disabled=true;
  }
}
async function submit(){
  if(busy)return;
  busy=true;
  el('submitOrder').disabled=true;
  el('problem').textContent='';
  try{
    if(!pending){
      const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
      pending={...Object.fromEntries(new FormData(form)),items:cart.map(({id,jumlah,harga,stok})=>({id,jumlah,harga,stok})),total:quote().total,mahasiswa:el('umm').checked,idempotency_key:key};
      localStorage.setItem(bucket+'Attempt',JSON.stringify(pending));
    }
    drawCart();
    const order=await apiJson(pos?'/api/orders':'/api/pesanan',{method:'POST',body:JSON.stringify(pending),signal:AbortSignal.timeout(10000)});
    const key=pending.idempotency_key;
    localStorage.removeItem(bucket+'Attempt');
    localStorage.removeItem(bucket);
    cart=[];pending=null;
    if(pos){
      form.reset();drawCart();openPayment(order);await loadShop();
    }else{
      localStorage.setItem('lastOrder',key);
      location.href='/struk.html#'+key;
    }
  }catch(e){
    if([400,409,410].includes(e.status)){
      pending=null;localStorage.removeItem(bucket+'Attempt');
      el('problem').textContent=e.message;
      await loadShop();
    }else el('problem').textContent='Hasil belum diketahui. Periksa koneksi dan coba lagi dengan pesanan yang sama.';
  }finally{
    busy=false;
    drawCart();drawMenu();
  }
}
el('catalog').onclick=e=>{
  const button = e.target.closest('button[data-add]');
  if (button && !button.disabled) change(Number(button.dataset.add), 1);
};
el('cart').onclick=e=>{
  if(!e.target.dataset.n)return;
  const id=e.target.parentNode.dataset.id;
  change(+id,+e.target.dataset.n);
  el('cart').querySelector('[data-id="'+id+'"] [data-n="'+e.target.dataset.n+'"]')?.focus();
};
el('filters').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return;
  category=e.target.dataset.cat||'';
  if(e.target.id==='reset')el('search').value='';
  drawMenu();
};
el('search').oninput=drawMenu;
el('retry').onclick=loadShop;
el('cartBar').onclick=()=>{el('basket').scrollIntoView();el('basket').focus({preventScroll:true})};
new IntersectionObserver(([entry])=>el('cartBar').classList.toggle('away',entry.isIntersecting)).observe(el('basket'));
el('umm').onchange=drawCart;
form.onsubmit=e=>{e.preventDefault();submit()};
loadShop();
