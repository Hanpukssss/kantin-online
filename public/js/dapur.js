let synced=0, sequence=0, canChange=false;
const offline=document.getElementById('offline');
const board=document.getElementById('kds-board');
document.getElementById('stage').onchange=e=>{
  for(const col of board.children)col.hidden=!!e.target.value&&!col.querySelector('#col-'+e.target.value);
};
function disconnect(){
  board.inert=true;
  offline.textContent='Koneksi terputus. Segarkan antrean. '+(synced?'Terakhir diperbarui '+new Date(synced).toLocaleTimeString():'');
}
window.addEventListener('offline',disconnect);
window.addEventListener('online',()=>loadKitchenOrders());
setInterval(()=>{if(synced && Date.now()-synced>10000) disconnect()},1000);
async function initDapur() {
  const ctx = await initAppShell({
    pageTitle: "Pesanan Dapur (KDS)",
    pageSub: "Pemantauan Status Pesanan",
    activeKey: "dapur",
  });
  if (!ctx) return;

  if (!["owner", "kasir", "dapur"].includes(ctx.user.role)) {
    document.querySelector("main.page-body").innerHTML = '<div class="kartu"><h2>Akses Ditolak</h2></div>';
    return;
  }
  canChange=ctx.user.role!=="kasir";
  await loadKitchenOrders();
  setInterval(loadKitchenOrders, 5000);
}

async function loadKitchenOrders() {
  const current=++sequence;
  let orders;
  try {
    orders=await apiJson("/api/kitchen/orders?include_done=true",{signal:AbortSignal.timeout(7500)});
  } catch(e){if(current===sequence)disconnect();return}
  if(current!==sequence)return;
  synced=Date.now();
  board.inert=false;
  offline.textContent='Diperbarui '+new Date(synced).toLocaleTimeString();
  document.getElementById('stops').textContent=orders.filter(o=>o.status_pembayaran==='refunded').map(o=>'Hentikan #'+o.nomor_antrean+' ('+o.nomor_transaksi+') · Direfund').join(' • ');
  orders=orders.filter(o=>o.status_pembayaran==='paid');
  const groups = {
    baru: [],
    diproses: [],
    siap_diambil: [],
    selesai: [],
  };
  for (const o of orders) {
    if (groups[o.status_dapur]) groups[o.status_dapur].push(o);
  }

  for (const status of ["baru", "diproses", "siap_diambil", "selesai"]) {
    const list = status === "selesai" ? groups[status].slice(-10).reverse() : groups[status];
    document.getElementById(`cnt-${status}`).textContent = String(groups[status].length);
    const colEl = document.getElementById(`col-${status}`);
    if (list.length === 0) {
      colEl.innerHTML = '<p class="kosong" style="font-size:12.5px">Tidak ada pesanan.</p>';
      continue;
    }

    colEl.innerHTML = "";
    for (const o of list) {
      const tipe = o.tipe_pesanan === "takeaway" ? "Dibawa pulang" : "Makan di tempat";
      const itemsHtml = o.items
        .map((i) => `<li><strong>${i.jumlah}×</strong> ${escHtml(i.nama)}</li>`)
        .join("");

      let nextBtn = "";
      if (o.status_dapur === "baru") {
        nextBtn = `<button type="button" class="btn-kecil" style="width:100%" onclick="ubahStatusDapur(${o.id}, 'diproses')">Mulai Proses</button>`;
      } else if (o.status_dapur === "diproses") {
        nextBtn = `<button type="button" class="btn-kecil" style="width:100%" onclick="ubahStatusDapur(${o.id}, 'siap_diambil')">Tandai Siap Diambil</button>`;
      } else if (o.status_dapur === "siap_diambil") {
        nextBtn = `<button type="button" class="btn-soft btn-kecil" style="width:100%" onclick="ubahStatusDapur(${o.id}, 'selesai')">Tandai Selesai</button>`;
      }

      if(!canChange)nextBtn="";
      const card = document.createElement("div");
      card.className = `kitchen-card status-${o.status_dapur}`;
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <strong class="mono" style="font-size:14px">Antrean #${o.nomor_antrean || o.id}</strong>
          <span class="badge badge-abu">${tipe}</span>
        </div>
        <div style="font-size:12px;color:var(--text-muted)">
          <span class="mono">${escHtml(o.nomor_transaksi)}</span> · <strong>${escHtml(o.nama_pembeli)}</strong><br/>
          ${formatTanggal(o.waktu)}
        </div>
        ${
          o.catatan
            ? `<p style="background:var(--warning-soft);border:1px solid #FDE68A;padding:5px 8px;border-radius:6px;font-size:12px;margin:8px 0 0">Catatan: <strong>${escHtml(
                o.catatan
              )}</strong></p>`
            : ""
        }
        <ul style="padding-left:18px;margin:10px 0;font-size:13px">${itemsHtml}</ul>
        ${nextBtn ? `<div style="margin-top:8px">${nextBtn}</div>` : ""}
      `;
      colEl.appendChild(card);
    }
  }
}

window.ubahStatusDapur = async function (orderId, nextStatus) {
  if(board.inert||!canChange||Date.now()-synced>10000)return loadKitchenOrders();
  board.inert=true;sequence++;
  try {
    await apiJson(`/api/kitchen/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status_dapur: nextStatus }),
    });
    showToast("Status pesanan dapur diperbarui.");
    await loadKitchenOrders();
  } catch (e) {
    showToast(e.message, "error");
    await loadKitchenOrders();
  }
};

document.getElementById("btn-refresh-dapur").addEventListener("click", loadKitchenOrders);
initDapur().catch(()=>{disconnect();document.getElementById("btn-refresh-dapur").onclick=()=>location.reload()});
