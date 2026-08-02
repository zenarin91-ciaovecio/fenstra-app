import React, { useState, useEffect, useMemo } from "react";
import { storage } from "./storage.js";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import {
  Plus, Trash2, Printer, Ruler, ClipboardList, Package,
  HardHat, CheckCircle2, Circle, X, Building2, Loader2,
  Truck, ImagePlus, ChevronDown, ChevronRight, Home as HomeIcon,
  ArrowLeft, Lock, Users, CalendarDays, ShieldCheck, Copy, CalendarPlus, Share2, Camera, Eraser, Settings, Link2, Send,
  FileText, Download, Monitor
} from "lucide-react";

// ---------- Design tokens ----------
const C = {
  bg: "#1C1E20",
  surface: "#232629",
  surface2: "#2C3033",
  border: "#3A3F43",
  text: "#EDEAE4",
  textDim: "#9BA1A6",
  brass: "#B08D57",
  brassDim: "#8A6F45",
  blue: "#6B96B3",
  green: "#84A377",
  red: "#C1666B",
};

const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');`;

const TIPI = ["Finestra", "Portafinestra", "Scorrevole", "Portoncino", "Fissa", "Vasistas", "Altro"];
const MATERIALI = ["PVC", "Alluminio", "Legno", "Legno-Alluminio"];
const LATI = ["Sinistra", "Destra"];
const SMONTAGGIO = ["No", "Sì"];
const SCORRIMENTI = ["Verticale", "Orizzontale"];
const STATI_ORDINE = ["Da ordinare", "Ordinato", "Consegnato"];

const emptyAccessorio = (extra = {}) => ({ presente: false, larghezza: "", altezza: "", ...extra });

// categorie a cui si applicano detrazioni di misura dal foro grezzo
const CATEGORIE_DETRAZIONE = ["Serramento", "Zanzariere", "Scuri"];
function regoleDetrazioneDefault() {
  const r = {};
  CATEGORIE_DETRAZIONE.forEach((c) => { r[c] = { l: 0, h: 0 }; });
  r.Serramento = { l: 30, h: 10 };
  r.Zanzariere = { l: 5, h: 5 };
  r.Scuri = { l: 5, h: 5 };
  return r;
}
// applica le detrazioni standard alle misure del foro per ottenere le misure di ogni categoria
// (solo per Serramento, Zanzariere, Scuri — cassonetto/cellini/tapparelle hanno misure indipendenti)
function applicaDetrazioni(v, regole) {
  const fl = parseFloat(v.foroLarghezza) || 0;
  const fh = parseFloat(v.foroAltezza) || 0;
  if (!fl || !fh) return v;
  const calc = (cat) => {
    const r = regole?.[cat] || { l: 0, h: 0 };
    return { l: Math.max(0, fl - (parseFloat(r.l) || 0)), h: Math.max(0, fh - (parseFloat(r.h) || 0)) };
  };
  const ser = calc("Serramento");
  const nuovo = { ...v, larghezza: String(ser.l), altezza: String(ser.h) };
  ["Zanzariere", "Scuri"].forEach((cat) => {
    const chiave = cat === "Zanzariere" ? "zanzariere" : "scuri";
    if (nuovo[chiave]?.presente) {
      const m = calc(cat);
      nuovo[chiave] = { ...nuovo[chiave], larghezza: String(m.l), altezza: String(m.h) };
    }
  });
  return nuovo;
}

const emptyVano = () => ({
  id: crypto.randomUUID(),
  numero: "",
  ambiente: "",
  tipo: TIPI[0],
  tipoAltro: "",
  foroLarghezza: "",
  foroAltezza: "",
  larghezza: "",
  altezza: "",
  materiale: MATERIALI[0],
  colore: "",
  vetro: "",
  apertoLato: "Sinistra",
  numAnte: "",
  smontaggioVecchio: "No",
  ferramenta: "Standard",
  coloreFerramenta: "",
  altezzaManiglia: "Standard",
  tipoManiglia: "Standard",
  tipoTelaio: "L",
  note: "",
  noteCollaudo: "",
  prezzo: "",
  montato: false,
  noteMontaggio: "",
  foto: [],
  fotoCantiere: [],
  cassonetto: emptyAccessorio({ profondita: "", materiale: "", colore: "", note: "" }),
  cellini: emptyAccessorio({ colore: "", modello: "", note: "" }),
  tapparelle: emptyAccessorio({ colore: "", note: "" }),
  zanzariere: emptyAccessorio({ colore: "", modello: "", scorrimento: "Verticale", note: "" }),
  scuri: emptyAccessorio({ modello: "", colore: "", note: "" }),
  coprifiliInterni: "",
  coprifiliEsterni: "",
});

function normalizeVano(v) {
  const base = emptyVano();
  return {
    ...base,
    ...v,
    cassonetto: { ...base.cassonetto, ...(v.cassonetto || {}) },
    cellini: { ...base.cellini, ...(v.cellini || {}) },
    tapparelle: { ...base.tapparelle, ...(v.tapparelle || {}) },
    zanzariere: { ...base.zanzariere, ...(v.zanzariere || {}) },
    scuri: { ...base.scuri, ...(v.scuri || {}) },
    foto: v.foto || [],
    fotoCantiere: v.fotoCantiere || [],
  };
}

// crea un nuovo vano precompilato con le specifiche dell'ultimo vano inserito
function templateVano(prev) {
  const base = emptyVano();
  if (!prev) return base;
  const clearDims = (a) => ({ ...a, larghezza: "", altezza: "", profondita: "", note: "" });
  return {
    ...base,
    tipo: prev.tipo,
    tipoAltro: prev.tipoAltro,
    materiale: prev.materiale,
    colore: prev.colore,
    vetro: prev.vetro,
    apertoLato: prev.apertoLato,
    ferramenta: prev.ferramenta,
    coloreFerramenta: prev.coloreFerramenta,
    altezzaManiglia: prev.altezzaManiglia,
    tipoManiglia: prev.tipoManiglia,
    tipoTelaio: prev.tipoTelaio,
    coprifiliInterni: prev.coprifiliInterni,
    coprifiliEsterni: prev.coprifiliEsterni,
    cassonetto: clearDims(prev.cassonetto),
    cellini: clearDims(prev.cellini),
    tapparelle: clearDims(prev.tapparelle),
    zanzariere: clearDims(prev.zanzariere),
    scuri: clearDims(prev.scuri),
  };
}

function mq(l, h) {
  const n = (parseFloat(l) || 0) * (parseFloat(h) || 0);
  return n / 1e6;
}
function ml(l, h, p) {
  return ((parseFloat(l) || 0) + (parseFloat(h) || 0) + (parseFloat(p) || 0)) / 1000;
}

function calcolaQuantitaPerCategoria(vani) {
  return [
    { categoria: "Serramento", label: "Serramenti", unit: "mq", count: vani.length, valore: vani.reduce((s, v) => s + mq(v.larghezza, v.altezza), 0) },
    { categoria: "Cassonetto", label: "Cassonetti", unit: "ml", count: vani.filter((v) => v.cassonetto?.presente).length, valore: vani.filter((v) => v.cassonetto?.presente).reduce((s, v) => s + ml(v.cassonetto.larghezza, v.cassonetto.altezza, v.cassonetto.profondita), 0) },
    { categoria: "Cellini", label: "Cellini", unit: "mq", count: vani.filter((v) => v.cellini?.presente).length, valore: vani.filter((v) => v.cellini?.presente).reduce((s, v) => s + mq(v.cellini.larghezza, v.cellini.altezza), 0) },
    { categoria: "Tapparelle", label: "Tapparelle", unit: "mq", count: vani.filter((v) => v.tapparelle?.presente).length, valore: vani.filter((v) => v.tapparelle?.presente).reduce((s, v) => s + mq(v.tapparelle.larghezza, v.tapparelle.altezza), 0) },
    { categoria: "Zanzariere", label: "Zanzariere", unit: "mq", count: vani.filter((v) => v.zanzariere?.presente).length, valore: vani.filter((v) => v.zanzariere?.presente).reduce((s, v) => s + mq(v.zanzariere.larghezza, v.zanzariere.altezza), 0) },
    { categoria: "Scuri", label: "Scuri", unit: "mq", count: vani.filter((v) => v.scuri?.presente).length, valore: vani.filter((v) => v.scuri?.presente).reduce((s, v) => s + mq(v.scuri.larghezza, v.scuri.altezza), 0) },
  ];
}

// calcola il preventivo (costi/margine/sconto/totale) di un qualsiasi progetto — riusata sia per il progetto
// aperto sia per l'export, così non c'è bisogno di aprirli uno a uno per conoscere il totale
function calcolaPreventivoProgetto(p) {
  const mqCat = calcolaQuantitaPerCategoria(p.vani || []);
  const totaleCategorie = mqCat.reduce((s, c) => s + c.valore * (parseFloat(p.prezziMq?.[c.categoria]) || 0), 0);
  const totaleExtra = (p.vociExtra || []).reduce((s, e) => s + (parseFloat(e.quantita) || 0) * (parseFloat(e.prezzoUnitario) || 0), 0);
  const totaleCosti = totaleCategorie + totaleExtra;
  const margineImporto = totaleCosti * ((parseFloat(p.margine) || 0) / 100);
  const totaleLordo = totaleCosti + margineImporto;
  const scontoImporto = totaleLordo * ((parseFloat(p.sconto) || 0) / 100);
  const margineNetto = margineImporto - scontoImporto;
  const totale = totaleLordo - scontoImporto;
  return { totaleCategorie, totaleExtra, totaleCosti, margineImporto, margineNetto, totaleLordo, scontoImporto, totale };
}

// normalizza un array di progetti grezzi (da storage o da un file importato) riempiendo i campi mancanti
// con i default corretti — usata sia al caricamento normale sia al ripristino di un backup
function normalizeProgettiArray(progettiGrezzi) {
  return (progettiGrezzi || []).map((p) => ({
    ...emptyProgetto(),
    ...p,
    vani: (p.vani || []).map(normalizeVano),
    prezziMq: p.prezziMq || {},
    ordiniCategoria: p.ordiniCategoria || {},
    vociExtra: p.vociExtra || [],
    vociOrdineExtra: p.vociOrdineExtra || [],
    allegati: p.allegati || [],
    modoSopralluogo: p.modoSopralluogo || "digitale",
    noteSopralluogo: p.noteSopralluogo || "",
    preventivoUfficiale: p.preventivoUfficiale || null,
    ultimoSnapshotCondiviso: p.ultimoSnapshotCondiviso || null,
    ultimoSnapshotPosatoriCondiviso: p.ultimoSnapshotPosatoriCondiviso || null,
    cantiere: { ...emptyProgetto().cantiere, ...(p.cantiere || {}) },
    collaudo: { ...emptyProgetto().collaudo, ...(p.collaudo || {}) },
    codiceCliente: p.codiceCliente || "",
    codicePosatori: p.codicePosatori || "",
    preventivoCliente: { ...emptyProgetto().preventivoCliente, ...(p.preventivoCliente || {}) },
    completato: p.completato || !!p.collaudo?.firma,
    completatoIl: p.completatoIl || (p.collaudo?.firma ? p.collaudo?.data || "" : ""),
  }));
}

// incrementa l'ultimo numero trovato in una stringa tipo "F1" -> "F2"
function incrementaNumero(numero) {
  const s = String(numero || "");
  const m = s.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return s ? `${s} 2` : "";
  const [, prefix, num, suffix] = m;
  const next = (parseInt(num, 10) + 1).toString().padStart(num.length, "0");
  return `${prefix}${next}${suffix}`;
}

// costruisce il link "aggiungi a Google Calendar" per un evento (giorno intero o con orario/luogo)
function formatGCalAllDay(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d)) return null;
  const next = new Date(d);
  next.setDate(d.getDate() + 1);
  const fmt = (dt) => dt.toISOString().slice(0, 10).replace(/-/g, "");
  return `${fmt(d)}/${fmt(next)}`;
}
function formatGCalConOra(dateStr, oraStr) {
  const start = new Date(`${dateStr}T${oraStr}:00`);
  if (isNaN(start)) return null;
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  return `${fmt(start)}/${fmt(end)}`;
}
function gcalLink(title, dateStr, details, ora, luogo) {
  const dates = ora ? formatGCalConOra(dateStr, ora) : formatGCalAllDay(dateStr);
  if (!dates) return null;
  const params = new URLSearchParams({ action: "TEMPLATE", text: title, dates, details: details || "" });
  if (luogo) params.set("location", luogo);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function emptyProgetto() {
  return {
    id: crypto.randomUUID(),
    cliente: { nome: "", indirizzo: "", telefono: "", data: "" },
    stato: "Bozza",
    noteRapide: "",
    completato: false,
    completatoIl: "",
    modoSopralluogo: "digitale", // "digitale" | "cartaceo"
    vani: [],
    noteSopralluogo: "",
    allegati: [],
    materiali: [],
    ordiniCategoria: {},
    vociExtra: [],
    vociOrdineExtra: [],
    margine: 0,
    sconto: 0,
    prezziMq: {},
    cantiere: { posatori: "", dataPrevista: "", agendaAggiornataIl: "", dataConfermata: false },
    collaudo: { nomeCliente: "", data: "", firma: null },
    codiceCliente: "",
    codicePosatori: "",
    preventivoCliente: { statoCliente: "Non inviato", firma: null, dataFirma: "" },
    preventivoUfficiale: null,
    ultimoSnapshotCondiviso: null,
    ultimoSnapshotPosatoriCondiviso: null,
  };
}

// codice breve leggibile per il link cliente
function generaCodiceCliente() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function compressImage(file, maxW = 700, quality = 0.55) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
// legge un file qualsiasi (foto di un disegno a mano, PDF, ecc.) come allegato del sopralluogo
function leggiAllegato(file) {
  return new Promise((resolve, reject) => {
    const isImage = file.type.startsWith("image/");
    const finalizza = (dati) => resolve({ id: crypto.randomUUID(), nome: file.name, tipo: file.type, immagine: isImage, dati });
    if (isImage) {
      compressImage(file, 1000, 0.65).then(finalizza).catch(reject);
    } else {
      const reader = new FileReader();
      reader.onload = () => finalizza(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    }
  });
}

// ---------- Genera un vero file PDF dalla sezione stampabile e lo apre in una nuova scheda ----------
// (prima si apriva direttamente la finestra di stampa del sistema: ora si crea un PDF vero,
// che si apre nel visualizzatore del browser; da lì l'utente stampa o salva come preferisce)
// La finestra si apre SUBITO (in modo sincrono, nello stesso istante del tocco/click): sui telefoni
// (soprattutto iPhone/Safari) il browser blocca le finestre aperte dopo un'attesa, anche breve.
// ---------- Apre un allegato caricato (preventivo ufficiale, file ordine, quaderno, ecc.) ----------
// I file caricati vengono salvati come base64 (data-URI): aprirli così direttamente non è affidabile
// su alcuni browser mobile. Li trasformiamo in un file vero (blob) prima di aprirli, ed apriamo la
// finestra SUBITO (come per i PDF generati) per non farla bloccare dal browser sui telefoni.
function apriAllegato(allegato) {
  if (!allegato?.dati) return;
  const finestra = window.open("", "_blank");
  try {
    const [meta, base64] = allegato.dati.split(",");
    const mimeMatch = meta.match(/data:(.*?);base64/);
    const mime = mimeMatch ? mimeMatch[1] : (allegato.tipo || "application/octet-stream");
    const byteChars = atob(base64);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) byteNumbers[i] = byteChars.charCodeAt(i);
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: mime });
    const url = URL.createObjectURL(blob);
    if (finestra && !finestra.closed) {
      finestra.location.href = url;
    } else {
      const a = document.createElement("a");
      a.href = url;
      a.download = allegato.nome || "file";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  } catch (e) {
    if (finestra && !finestra.closed) finestra.close();
  }
}

async function apriPdfDaStampa() {
  const finestra = window.open("", "_blank");
  const nodo = document.querySelector(".print-area");
  if (!nodo) { if (finestra) finestra.close(); return; }
  // il contenuto stampabile è "display: none" finché non si stampa davvero: va reso
  // visibile un istante per poterlo fotografare, poi si rimette come stava
  const stileOriginale = { display: nodo.style.display, background: nodo.style.background, color: nodo.style.color };
  nodo.style.display = "block";
  nodo.style.background = "#ffffff";
  nodo.style.color = "#111111";
  try {
    const canvas = await html2canvas(nodo, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    const imgData = canvas.toDataURL("image/jpeg", 0.92);
    let heightLeft = imgHeight;
    let position = 0;
    pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;
    while (heightLeft > 0) {
      position -= pageHeight;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }
    const blob = pdf.output("blob");
    const url = URL.createObjectURL(blob);
    if (finestra && !finestra.closed) {
      finestra.location.href = url;
    } else {
      // il browser ha comunque bloccato la finestra: scarichiamo il file come alternativa
      const a = document.createElement("a");
      a.href = url;
      a.download = "documento.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  } catch (e) {
    if (finestra && !finestra.closed) finestra.close();
  } finally {
    nodo.style.display = stileOriginale.display;
    nodo.style.background = stileOriginale.background;
    nodo.style.color = stileOriginale.color;
  }
}


function VanoDiagram({ larghezza, altezza, numAnte, tipo, apertoLato }) {
  const w = 120, h = 90, pad = 22;
  const ratio = larghezza && altezza ? Math.min(larghezza / altezza, 2) : 1;
  const rw = Math.max(40, Math.min(w, w * (ratio / 1.3)));
  const rh = Math.max(30, h - 10);
  const x0 = pad, y0 = 12;
  const n = Math.max(1, parseInt(numAnte) || 1);
  const antaW = rw / n;
  const showSlide = tipo === "Scorrevole";
  const showChevron = tipo !== "Fissa" && !showSlide;

  function hingeSide(i) {
    if (n === 1) return apertoLato === "Destra" ? "right" : "left";
    return i < n / 2 ? "right" : "left";
  }

  return (
    <svg width={w + pad + 30} height={h + 30} style={{ overflow: "visible", flexShrink: 0 }}>
      <rect x={x0} y={y0} width={rw} height={rh} fill="none" stroke={C.blue} strokeWidth="1.5" />

      {Array.from({ length: n - 1 }).map((_, i) => (
        <line key={i} x1={x0 + antaW * (i + 1)} y1={y0} x2={x0 + antaW * (i + 1)} y2={y0 + rh} stroke={C.blue} strokeWidth="1" />
      ))}

      {showChevron && Array.from({ length: n }).map((_, i) => {
        const ax0 = x0 + antaW * i;
        const ax1 = ax0 + antaW;
        const side = hingeSide(i);
        const hingeX = side === "left" ? ax0 + 2 : ax1 - 2;
        const openX = side === "left" ? ax1 - 2 : ax0 + 2;
        return (
          <g key={i}>
            <line x1={hingeX} y1={y0 + rh / 2} x2={openX} y2={y0 + 3} stroke={C.brass} strokeWidth="1" strokeDasharray="2,2" />
            <line x1={hingeX} y1={y0 + rh / 2} x2={openX} y2={y0 + rh - 3} stroke={C.brass} strokeWidth="1" strokeDasharray="2,2" />
          </g>
        );
      })}

      {showSlide && (
        <g>
          <line x1={x0 + 8} y1={y0 + rh / 2} x2={x0 + rw - 8} y2={y0 + rh / 2} stroke={C.brass} strokeWidth="1" strokeDasharray="3,2" />
          <polygon points={`${x0 + 8},${y0 + rh / 2} ${x0 + 14},${y0 + rh / 2 - 4} ${x0 + 14},${y0 + rh / 2 + 4}`} fill={C.brass} />
          <polygon points={`${x0 + rw - 8},${y0 + rh / 2} ${x0 + rw - 14},${y0 + rh / 2 - 4} ${x0 + rw - 14},${y0 + rh / 2 + 4}`} fill={C.brass} />
        </g>
      )}

      <line x1={x0} y1={y0 + rh + 10} x2={x0 + rw} y2={y0 + rh + 10} stroke={C.blue} strokeWidth="1" />
      <line x1={x0} y1={y0 + rh + 6} x2={x0} y2={y0 + rh + 14} stroke={C.blue} strokeWidth="1" />
      <line x1={x0 + rw} y1={y0 + rh + 6} x2={x0 + rw} y2={y0 + rh + 14} stroke={C.blue} strokeWidth="1" />
      <text x={x0 + rw / 2} y={y0 + rh + 24} textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="9" fill={C.textDim}>
        {larghezza || "—"} mm
      </text>
      <line x1={x0 + rw + 10} y1={y0} x2={x0 + rw + 10} y2={y0 + rh} stroke={C.blue} strokeWidth="1" />
      <line x1={x0 + rw + 6} y1={y0} x2={x0 + rw + 14} y2={y0} stroke={C.blue} strokeWidth="1" />
      <line x1={x0 + rw + 6} y1={y0 + rh} x2={x0 + rw + 14} y2={y0 + rh} stroke={C.blue} strokeWidth="1" />
      <text x={x0 + rw + 24} y={y0 + rh / 2} textAnchor="middle" fontFamily="IBM Plex Mono" fontSize="9" fill={C.textDim} transform={`rotate(90 ${x0 + rw + 24} ${y0 + rh / 2})`}>
        {altezza || "—"} mm
      </text>
    </svg>
  );
}

function Field({ label, children, full }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.textDim, fontFamily: "Inter", gridColumn: full ? "1 / -1" : undefined }}>
      {label}
      {children}
    </label>
  );
}

const inputStyle = {
  background: C.surface2,
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  padding: "8px 10px",
  color: C.text,
  fontFamily: "Inter",
  fontSize: 14,
  outline: "none",
  width: "100%",
};

function TabButton({ active, onClick, icon: Icon, children, locked }) {
  return (
    <button
      onClick={onClick}
      disabled={locked}
      style={{
        display: "flex", alignItems: "center", gap: 8,
        padding: "10px 14px",
        background: active ? C.surface2 : "transparent",
        border: "none",
        borderBottom: active ? `2px solid ${C.brass}` : "2px solid transparent",
        color: locked ? "#5a5f63" : active ? C.text : C.textDim,
        fontFamily: "Oswald", fontWeight: 500, fontSize: 13,
        letterSpacing: "0.03em", textTransform: "uppercase",
        cursor: locked ? "not-allowed" : "pointer", whiteSpace: "nowrap",
      }}
    >
      {locked ? <Lock size={13} /> : <Icon size={15} />}
      {children}
    </button>
  );
}

function Chip({ children, color }) {
  const c = color || C.brass;
  return (
    <span style={{
      fontSize: 10, fontFamily: "IBM Plex Mono", color: c,
      border: `1px solid ${c}`, borderRadius: 20, padding: "2px 8px",
    }}>{children}</span>
  );
}

function StatoBadge({ stato }) {
  const ok = stato === "Confermato";
  return (
    <span style={{
      fontSize: 11, fontFamily: "Oswald", textTransform: "uppercase", letterSpacing: "0.04em",
      color: ok ? C.green : C.textDim, border: `1px solid ${ok ? C.green : C.border}`,
      borderRadius: 20, padding: "3px 10px", display: "inline-flex", alignItems: "center", gap: 5,
    }}>
      {ok ? <ShieldCheck size={12} /> : <Circle size={10} />} {stato}
    </span>
  );
}

function ImpostazioniDetrazioni({ regole, setRegole, onChiudi, onEsportaBackup, onEsportaCSV, onImportaFile, importPreview, importErrore, onConfermaImport, onAnnullaImport, numeroProgettiAttuali }) {
  function upd(cat, campo, val) {
    setRegole((prev) => ({ ...prev, [cat]: { ...prev[cat], [campo]: val } }));
  }

  // schermata di conferma quando è stato scelto un file di backup da importare: mostra cosa succederebbe
  // prima di sostituire davvero i dati (condivisi con tutti gli utenti)
  if (importPreview) {
    return (
      <div className="no-print" style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50,
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}>
        <div style={{ background: C.bg, border: `1px solid ${C.red}`, borderRadius: 12, padding: 20, maxWidth: 440, width: "100%" }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 15, textTransform: "uppercase", color: C.red, margin: "0 0 10px" }}>Conferma ripristino backup</h3>
          <p style={{ fontSize: 13, color: C.text, marginTop: 0 }}>
            Questo file contiene <strong>{importPreview.progetti?.length ?? 0} progetti</strong>
            {importPreview.esportatoIl ? ` (esportato il ${new Date(importPreview.esportatoIl).toLocaleDateString("it-IT")})` : ""}.
          </p>
          <p style={{ fontSize: 13, color: C.red }}>
            Sostituirà tutti i <strong>{numeroProgettiAttuali} progetti attuali</strong>. Non si può annullare dopo.
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button onClick={onAnnullaImport} style={{ flex: 1, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "10px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600 }}>
              Annulla
            </button>
            <button onClick={onConfermaImport} style={{ flex: 1, background: C.red, border: "none", color: "white", borderRadius: 6, padding: "10px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600 }}>
              Sostituisci tutto
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="no-print" style={{
      position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
    }}>
      <div style={{ background: C.bg, border: `1px solid ${C.border}`, borderRadius: 12, padding: 20, maxWidth: 480, width: "100%", maxHeight: "85vh", overflow: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 15, textTransform: "uppercase", color: C.brass, margin: 0 }}>Impostazioni</h3>
          <button onClick={onChiudi} style={{ background: "none", border: "none", color: C.textDim, cursor: "pointer" }}><X size={18} /></button>
        </div>

        <h4 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.textDim, margin: "16px 0 6px" }}>Backup e dati</h4>
        <p style={{ fontSize: 11, color: C.textDim, marginTop: 0, marginBottom: 12 }}>
          Tutti i dati vivono in uno storage condiviso: portati via una copia ogni tanto, così hai sempre un modo per recuperarli.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <button onClick={onEsportaBackup} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }}>
            <Send size={13} style={{ transform: "rotate(90deg)" }} /> Esporta backup completo
          </button>
          <button onClick={onEsportaCSV} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
            Esporta elenco (CSV/Excel)
          </button>
        </div>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: `1px dashed ${C.border}`, color: C.textDim, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, marginBottom: 4 }}>
          Ripristina da un backup...
          <input type="file" accept="application/json,.json" onChange={(e) => { if (e.target.files[0]) onImportaFile(e.target.files[0]); e.target.value = ""; }} style={{ display: "none" }} />
        </label>
        {importErrore && <div style={{ fontSize: 11, color: C.red, marginBottom: 8 }}>{importErrore}</div>}

        <h4 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.textDim, margin: "20px 0 6px" }}>Detrazioni standard misure</h4>
        <p style={{ fontSize: 12, color: C.textDim, marginTop: 0, marginBottom: 16 }}>
          Quanto togliere dalla misura del foro (in mm) per ottenere le misure di ogni categoria. Stessa regola per PVC, legno e alluminio. Valide per ogni nuovo foro — resta sempre possibile correggere a mano il singolo caso.
        </p>
        <div style={{ display: "grid", gap: 10 }}>
          {CATEGORIE_DETRAZIONE.map((cat) => (
            <div key={cat} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, alignItems: "end" }}>
              <div style={{ fontFamily: "Oswald", fontSize: 13, alignSelf: "center" }}>{cat}</div>
              <Field label="Larghezza (mm)">
                <input type="number" style={inputStyle} value={regole[cat]?.l ?? 0} onChange={(e) => upd(cat, "l", e.target.value)} />
              </Field>
              <Field label="Altezza (mm)">
                <input type="number" style={inputStyle} value={regole[cat]?.h ?? 0} onChange={(e) => upd(cat, "h", e.target.value)} />
              </Field>
            </div>
          ))}
        </div>
        <button onClick={onChiudi} style={{ marginTop: 20, width: "100%", background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "10px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600 }}>
          Fatto
        </button>
      </div>
    </div>
  );
}

// =========================================================
// APP
// =========================================================

function ClientPortal({ codice }) {
  const [stato, setStato] = useState("carica"); // carica | ok | errore
  const [dati, setDati] = useState(null);
  const [firmaBozza, setFirmaBozza] = useState(null); // firma disegnata ma non ancora confermata
  const [printSoloCollaudo, setPrintSoloCollaudo] = useState(false);
  useEffect(() => {
    if (printSoloCollaudo) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloCollaudo(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloCollaudo]);

  async function carica() {
    try {
      const res = await storage.get(`cliente:${codice}`, true);
      if (res?.value) {
        setDati((prev) => {
          const nuovo = JSON.parse(res.value);
          // non sovrascrivere una firma appena data localmente con una versione più vecchia arrivata nel frattempo
          if (prev?.preventivoCliente?.statoCliente === "Accettato" && nuovo.preventivoCliente?.statoCliente !== "Accettato") {
            return { ...nuovo, preventivoCliente: prev.preventivoCliente };
          }
          return nuovo;
        });
        setStato("ok");
      } else {
        setStato("errore");
      }
    } catch (e) {
      setStato((prev) => (prev === "ok" ? prev : "errore")); // se era già andata bene, un errore di rete temporaneo non fa sparire la pagina
    }
  }

  useEffect(() => {
    carica();
    // la pagina del cliente si aggiorna da sola ogni 20 secondi, mentre resta aperta
    const interval = setInterval(carica, 20000);
    return () => clearInterval(interval);
  }, [codice]);

  async function firma(dataURL) {
    if (!dati) return;
    const aggiornato = {
      ...dati,
      preventivoCliente: { statoCliente: "Accettato", firma: dataURL, dataFirma: new Date().toISOString().slice(0, 10) },
    };
    setDati(aggiornato);
    try {
      await storage.set(`cliente:${codice}`, JSON.stringify(aggiornato), true);
    } catch (e) { /* silenzioso: il dato resta comunque visibile localmente */ }
  }

  if (stato === "carica") {
    return <div style={{ minHeight: "100vh", background: C.bg, color: C.text, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Oswald", fontSize: 14 }}>Caricamento…</div>;
  }
  if (stato === "errore" || !dati) {
    return (
      <div style={{ minHeight: "100vh", background: C.bg, color: C.text, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center" }}>
        <div>
          <p style={{ fontFamily: "Oswald", fontSize: 16 }}>Link non trovato</p>
          <p style={{ fontSize: 13, color: C.textDim }}>Il preventivo non è ancora stato condiviso, o il link non è corretto. Contatta il tuo serramentista.</p>
        </div>
      </div>
    );
  }

  const accettato = dati.preventivoCliente?.statoCliente === "Accettato";
  const tappe = [
    { label: "Sopralluogo effettuato", fatto: true },
    { label: accettato ? "Preventivo accettato" : "Preventivo in attesa di accettazione", fatto: accettato },
    { label: dati.statoMateriali ? `Materiali: ${dati.statoMateriali}` : "Materiali da ordinare", fatto: dati.statoMateriali === "Consegnato" },
    { label: dati.dataCantiere ? `Montaggio previsto: ${dati.dataCantiere}${dati.dataCantiereConfermata ? " (confermata)" : " (da confermare)"}` : "Data montaggio da definire", fatto: !!dati.dataCantiere && dati.dataCantiereConfermata },
    { label: dati.collaudoFatto ? "Collaudo completato" : "Collaudo da effettuare", fatto: dati.collaudoFatto },
  ];

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "Inter, sans-serif" }}>
      <style>{`${FONT_IMPORT} * { box-sizing: border-box; } input::placeholder, textarea::placeholder { color: #6b7075; } .print-area { display: none; }`}</style>
      <style media="print">{`body { background: white !important; } .no-print { display: none !important; } .print-area { display: block !important; background: white !important; color: black !important; }`}</style>
      <header style={{ borderBottom: `1px solid ${C.border}`, padding: "16px 20px" }}>
        <div style={{ fontFamily: "Oswald", fontSize: 18, fontWeight: 600 }}>{dati.cliente?.nome || "Cliente"}</div>
        <div style={{ fontSize: 12, color: C.textDim }}>{dati.cliente?.indirizzo}</div>
      </header>

      <main style={{ padding: 20, maxWidth: 640, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
        <section>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: "0 0 10px" }}>Stato del tuo ordine</h3>
          <div style={{ display: "grid", gap: 8 }}>
            {tappe.map((t, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
                {t.fatto ? <CheckCircle2 size={16} color={C.green} /> : <Circle size={16} color={C.textDim} />}
                <span style={{ fontSize: 13, color: t.fatto ? C.text : C.textDim }}>{t.label}</span>
              </div>
            ))}
          </div>
        </section>

        {((dati.preventivo && dati.preventivo.length > 0) || (dati.vociExtra && dati.vociExtra.length > 0)) && (
        <section>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: "0 0 10px" }}>Preventivo</h3>
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: C.surface2, textAlign: "left" }}>
                  <th style={th}>Categoria</th><th style={th}>Quantità</th><th style={th}>Prezzo unit. (€)</th><th style={th}>Subtot. (€)</th>
                </tr>
              </thead>
              <tbody>
                {(dati.preventivo || []).map((c, i) => (
                  <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={td}>{c.label} <span style={{ color: C.textDim }}>({c.count})</span></td>
                    <td style={td}>{c.valore.toFixed(2)} {c.unit}</td>
                    <td style={td}>{c.prezzoUnitario.toFixed(2)}</td>
                    <td style={td}>{(c.valore * c.prezzoUnitario).toFixed(2)}</td>
                  </tr>
                ))}
                {(dati.vociExtra || []).map((e, i) => {
                  const q = parseFloat(e.quantita) || 0, pu = parseFloat(e.prezzoUnitario) || 0;
                  return (
                    <tr key={`extra-${i}`} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={td}>{e.descrizione}</td><td style={td}>{q}</td><td style={td}>{pu.toFixed(2)}</td><td style={td}>{(q * pu).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {dati.scontoPercentuale > 0 && (
            <div style={{ textAlign: "right", marginTop: 10, fontSize: 13, color: C.textDim }}>
              Totale: € {(dati.totaleLordo || 0).toFixed(2)} — Sconto {dati.scontoPercentuale}%: −€ {((dati.totaleLordo || 0) - (dati.totale || 0)).toFixed(2)}
            </div>
          )}
          <div style={{ textAlign: "right", marginTop: 4, fontFamily: "Oswald", fontSize: 22, fontWeight: 600, color: C.brass }}>
            Totale: € {(dati.totale || 0).toFixed(2)}
          </div>
        </section>
        )}

        {dati.preventivoUfficiale && (
          <section>
            <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: "0 0 10px" }}>Preventivo ufficiale</h3>
            <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, display: "flex", alignItems: "center", gap: 12 }}>
              {dati.preventivoUfficiale.immagine ? (
                <img src={dati.preventivoUfficiale.dati} alt={dati.preventivoUfficiale.nome} style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6 }} />
              ) : (
                <ImagePlus size={24} color={C.textDim} />
              )}
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13 }}>{dati.preventivoUfficiale.nome}</div>
                <div style={{ fontSize: 11, color: C.textDim }}>Caricato il {dati.preventivoUfficiale.caricatoIl}</div>
              </div>
              <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(dati.preventivoUfficiale); }} style={{ background: C.brass, color: C.bg, borderRadius: 6, padding: "8px 14px", fontSize: 12, textDecoration: "none", fontFamily: "Oswald", fontWeight: 600, cursor: "pointer" }}>
                Apri
              </a>
            </div>
          </section>
        )}

        <section>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: "0 0 10px" }}>Accettazione</h3>
          {accettato ? (
            <div style={{ background: C.surface, border: `1px solid ${C.green}`, borderRadius: 10, padding: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.green, fontFamily: "Oswald", fontSize: 14 }}>
                <CheckCircle2 size={16} /> Preventivo accettato il {dati.preventivoCliente.dataFirma}
              </div>
              {dati.preventivoCliente.firma && <img src={dati.preventivoCliente.firma} alt="Firma" style={{ height: 60, marginTop: 10, background: "#fff", borderRadius: 6 }} />}
            </div>
          ) : (
            <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14 }}>
              <p style={{ fontSize: 13, color: C.textDim, marginTop: 0 }}>Firma qui sotto, poi conferma con il tasto qui a fianco per accettare il preventivo.</p>
              <SignaturePad value={firmaBozza} onChange={(v) => setFirmaBozza(v)} />
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
                <button
                  onClick={() => firmaBozza && firma(firmaBozza)}
                  disabled={!firmaBozza}
                  style={{
                    display: "flex", alignItems: "center", gap: 6,
                    background: firmaBozza ? C.brass : C.surface2,
                    color: firmaBozza ? C.bg : C.textDim,
                    border: `1px solid ${firmaBozza ? C.brass : C.border}`,
                    borderRadius: 6, padding: "10px 16px", cursor: firmaBozza ? "pointer" : "not-allowed",
                    fontFamily: "Oswald", fontWeight: 600, fontSize: 13,
                  }}
                >
                  <CheckCircle2 size={15} /> Conferma firma
                </button>
                {!firmaBozza && <span style={{ fontSize: 11, color: C.textDim }}>Disegna prima la firma qui sopra</span>}
              </div>
            </div>
          )}
        </section>

        {dati.materialiPerCategoria && dati.materialiPerCategoria.length > 0 && (
          <section>
            <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: "0 0 10px" }}>Stato ordini materiali</h3>
            <div style={{ display: "grid", gap: 8 }}>
              {dati.materialiPerCategoria.map((m, i) => {
                const colore = m.stato === "Consegnato" ? C.green : m.stato === "Ordinato" ? C.brass : C.red;
                return (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
                    <div style={{ width: 9, height: 9, borderRadius: "50%", background: colore, flexShrink: 0 }} />
                    <span style={{ fontSize: 13, flex: 1 }}>{m.categoria}</span>
                    <span style={{ fontSize: 12, color: colore, fontFamily: "Oswald" }}>{m.stato}</span>
                    {m.dataArrivo && <span style={{ fontSize: 11, color: C.textDim }}>arrivo: {m.dataArrivo}</span>}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {dati.collaudoPosizioni && dati.collaudoPosizioni.length > 0 && (
          <section>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: 0 }}>Scheda collaudo</h3>
              <button onClick={() => setPrintSoloCollaudo(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
                <Printer size={13} /> Stampa collaudo
              </button>
            </div>
            <div style={{ display: "grid", gap: 8 }}>
              {dati.collaudoPosizioni.map((pos, i) => (
                <div key={i} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                    <div style={{ fontFamily: "Oswald", fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
                      {pos.montato ? <CheckCircle2 size={14} color={C.green} /> : <Circle size={14} color={C.textDim} />}
                      {pos.numero} · {pos.ambiente}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {pos.categorie.map((cat) => <Chip key={cat}>{cat}</Chip>)}
                    </div>
                  </div>
                  {pos.note && <div style={{ fontSize: 12, color: C.textDim, marginBottom: 6 }}>{pos.note}</div>}
                  {pos.foto && pos.foto.length > 0 ? (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {pos.foto.map((f, fi) => (
                        <img key={fi} src={f} alt="" style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: C.textDim, fontStyle: "italic" }}>Nessuna foto ancora caricata.</div>
                  )}
                </div>
              ))}
            </div>
            {dati.collaudoFirma && (
              <div style={{ marginTop: 10, textAlign: "right" }}>
                <div style={{ fontSize: 12, color: C.textDim }}>Collaudo firmato il {dati.collaudoData}</div>
                <img src={dati.collaudoFirma} alt="Firma collaudo" style={{ height: 50, marginTop: 6, background: "#fff", borderRadius: 6 }} />
              </div>
            )}
          </section>
        )}
      </main>
      <PrintDoc
        tab="cantiere"
        cliente={dati.cliente || {}}
        vani={dati.collaudoPosizioni || []}
        ordiniCategoria={{}}
        vociOrdineExtra={[]}
        mqPerCategoria={[]}
        prezziMq={{}}
        vociExtra={[]}
        margine={0}
        sconto={0}
        calcolo={{ totaleCosti: 0, margineNetto: 0, scontoImporto: 0, totale: 0 }}
        totale={0}
        cantiere={{}}
        collaudo={{ nomeCliente: dati.collaudoNomeCliente, data: dati.collaudoData, firma: dati.collaudoFirma }}
        soloCollaudo={printSoloCollaudo}
      />
    </div>
  );
}

function PosatoriPortal({ codice }) {
  const [stato, setStato] = useState("carica"); // carica | ok | errore
  const [dati, setDati] = useState(null);
  const [salvataggioStato, setSalvataggioStato] = useState("");
  const [printSoloCollaudo, setPrintSoloCollaudo] = useState(false);
  const [printSoloRiepilogo, setPrintSoloRiepilogo] = useState(false);

  useEffect(() => {
    if (printSoloCollaudo) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloCollaudo(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloCollaudo]);
  useEffect(() => {
    if (printSoloRiepilogo) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloRiepilogo(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloRiepilogo]);

  async function carica() {
    try {
      const res = await storage.get(`posatori:${codice}`, true);
      if (res?.value) {
        setDati(JSON.parse(res.value));
        setStato("ok");
      } else {
        setStato("errore");
      }
    } catch (e) {
      setStato((prev) => (prev === "ok" ? prev : "errore"));
    }
  }

  useEffect(() => {
    carica();
  }, [codice]);

  async function salva(aggiornamento) {
    if (!dati) return;
    const aggiornato = { ...dati, ...aggiornamento };
    setDati(aggiornato);
    try {
      await storage.set(`posatori:${codice}`, JSON.stringify(aggiornato), true);
      setSalvataggioStato("Salvato ✓");
      setTimeout(() => setSalvataggioStato(""), 2000);
    } catch (e) {
      setSalvataggioStato("Errore nel salvataggio, riprova.");
    }
  }

  const setVani = (val) => salva({ vani: typeof val === "function" ? val(dati.vani || []) : val });
  const setCantiere = (val) => salva({ cantiere: { ...(dati.cantiere || {}), ...(typeof val === "function" ? val(dati.cantiere || {}) : val) } });
  const setCollaudo = (val) => salva({ collaudo: { ...(dati.collaudo || {}), ...(typeof val === "function" ? val(dati.collaudo || {}) : val) } });

  if (stato === "carica") {
    return <div style={{ minHeight: "100vh", background: C.bg, color: C.text, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Oswald", fontSize: 14 }}>Caricamento…</div>;
  }
  if (stato === "errore" || !dati) {
    return (
      <div style={{ minHeight: "100vh", background: C.bg, color: C.text, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center" }}>
        <div>
          <p style={{ fontFamily: "Oswald", fontSize: 16 }}>Link non trovato</p>
          <p style={{ fontSize: 13, color: C.textDim }}>La scheda cantiere non è ancora stata condivisa, o il link non è corretto. Contatta l'ufficio.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "Inter, sans-serif" }}>
      <style>{`${FONT_IMPORT} * { box-sizing: border-box; } input::placeholder, textarea::placeholder { color: #6b7075; } input:focus, textarea:focus { border-color: ${C.brass} !important; } .print-area { display: none; }`}</style>
      <style media="print">{`body { background: white !important; } .no-print { display: none !important; } .print-area { display: block !important; background: white !important; color: black !important; }`}</style>
      <header style={{ borderBottom: `1px solid ${C.border}`, padding: "16px 20px", display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 34, height: 34, borderRadius: 8, background: C.brass, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <HardHat size={18} color={C.bg} />
        </div>
        <div>
          <div style={{ fontFamily: "Oswald", fontSize: 18, fontWeight: 600 }}>{dati.cliente?.nome || "Cantiere"}</div>
          <div style={{ fontSize: 12, color: C.textDim }}>{dati.cliente?.indirizzo}</div>
        </div>
      </header>
      <main style={{ padding: 20, maxWidth: 900, margin: "0 auto" }}>
        {dati.noteSopralluogo && (
          <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, marginBottom: 16, fontSize: 13 }}>
            <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, marginBottom: 6 }}>Note dal sopralluogo</div>
            {dati.noteSopralluogo}
          </div>
        )}
        <CantiereTab
          vani={dati.vani || []}
          setVani={setVani}
          cantiere={dati.cantiere || {}}
          setCantiere={setCantiere}
          collaudo={dati.collaudo || {}}
          setCollaudo={setCollaudo}
          onSalva={() => setSalvataggioStato("Salvato ✓")}
          onStampaCollaudo={() => setPrintSoloCollaudo(true)}
          onStampaRiepilogo={() => setPrintSoloRiepilogo(true)}
          onLavoroCompletato={() => salva({ completatoDaPosatori: true })}
          modoSopralluogo={dati.modoSopralluogo}
          allegati={dati.allegati}
          noteSopralluogo={dati.noteSopralluogo}
        />
        {salvataggioStato && <div style={{ fontSize: 12, color: C.textDim, textAlign: "center", marginTop: 10 }}>{salvataggioStato}</div>}
      </main>
      <PrintDoc
        tab="cantiere"
        cliente={dati.cliente || {}}
        vani={dati.vani || []}
        ordiniCategoria={{}}
        vociOrdineExtra={[]}
        mqPerCategoria={[]}
        prezziMq={{}}
        vociExtra={[]}
        margine={0}
        sconto={0}
        calcolo={{ totaleCosti: 0, margineNetto: 0, scontoImporto: 0, totale: 0 }}
        totale={0}
        cantiere={dati.cantiere || {}}
        collaudo={dati.collaudo || {}}
        soloCollaudo={printSoloCollaudo}
        soloRiepilogo={printSoloRiepilogo}
        modoSopralluogo={dati.modoSopralluogo}
        allegati={dati.allegati}
        noteSopralluogo={dati.noteSopralluogo}
      />
    </div>
  );
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [progetti, setProgetti] = useState([]);
  const [eventiPersonali, setEventiPersonali] = useState([]);
  const [homeView, setHomeView] = useState("bozze");
  const [regoleDetrazioni, setRegoleDetrazioni] = useState(regoleDetrazioneDefault());
  const [mostraImpostazioni, setMostraImpostazioni] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState("sopralluogo");
  const [editing, setEditing] = useState(null);

  // se l'URL contiene #cliente=CODICE mostriamo il portale cliente al posto dell'app professionale
  const [codiceClienteURL] = useState(() => {
    const m = (typeof window !== "undefined" ? window.location.hash : "").match(/cliente=([A-Za-z0-9]+)/);
    return m ? m[1].toUpperCase() : null;
  });
  if (codiceClienteURL) {
    return <ClientPortal codice={codiceClienteURL} />;
  }

  // se l'URL contiene #posatori=CODICE mostriamo il portale posatori (scheda cantiere) al posto dell'app professionale
  const [codicePosatoriURL] = useState(() => {
    const m = (typeof window !== "undefined" ? window.location.hash : "").match(/posatori=([A-Za-z0-9]+)/);
    return m ? m[1].toUpperCase() : null;
  });
  if (codicePosatoriURL) {
    return <PosatoriPortal codice={codicePosatoriURL} />;
  }

  // il ruolo non esiste più: un'unica modalità di accesso, niente selezione

  useEffect(() => {
    (async () => {
      try {
        const res = await storage.get("serramenti-progetti", true);
        if (res && res.value) {
          const data = JSON.parse(res.value);
          setProgetti(normalizeProgettiArray(data.progetti));
          setEventiPersonali(data.eventiPersonali || []);
          setRegoleDetrazioni(data.regoleDetrazioni || regoleDetrazioneDefault());
        }
      } catch (e) {
        // nessun dato salvato ancora
      }
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(async () => {
      try {
        await storage.set("serramenti-progetti", JSON.stringify({ progetti, eventiPersonali, regoleDetrazioni }), true);
      } catch (e) {
        console.error("Errore salvataggio", e);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [progetti, eventiPersonali, regoleDetrazioni, loaded]);

  const progetto = progetti.find((p) => p.id === openId) || null;

  // se il tab attivo viene bloccato (sopralluogo non confermato), torna a sopralluogo
  useEffect(() => {
    if (progetto && progetto.stato !== "Confermato" && ["ordine", "materiali", "cantiere"].includes(tab)) {
      setTab("sopralluogo");
    }
  }, [progetto?.stato, tab]);

  function updateProgetto(id, patchOrFn) {
    setProgetti((prev) => prev.map((p) => (p.id === id ? { ...p, ...(typeof patchOrFn === "function" ? patchOrFn(p) : patchOrFn) } : p)));
  }

  function apriProgetto(id) {
    setOpenId(id);
    setTab("sopralluogo");
    setEditing(null);
  }
  function nuovoProgetto() {
    const p = emptyProgetto();
    setProgetti((prev) => [p, ...prev]);
    apriProgetto(p.id);
  }
  function nuovoProgettoConCliente(clienteParziale) {
    const p = emptyProgetto();
    p.cliente = { ...p.cliente, ...clienteParziale };
    setProgetti((prev) => [p, ...prev]);
    apriProgetto(p.id);
  }
  function eliminaProgetto(id) {
    setProgetti((prev) => prev.filter((p) => p.id !== id));
    if (openId === id) setOpenId(null);
  }
  function toggleConferma(id) {
    updateProgetto(id, (p) => ({ stato: p.stato === "Confermato" ? "Bozza" : "Confermato" }));
  }
  function aggiornaNoteRapide(id, val) {
    updateProgetto(id, { noteRapide: val });
  }
  function toggleCompletato(id) {
    updateProgetto(id, (p) => ({
      completato: !p.completato,
      completatoIl: !p.completato ? new Date().toISOString().slice(0, 10) : p.completatoIl,
    }));
  }
  function toggleCompletatoSeNonGia(id) {
    updateProgetto(id, (p) => (p.completato ? {} : { completato: true, completatoIl: new Date().toISOString().slice(0, 10) }));
  }

  function scaricaFile(contenuto, nomeFile, tipo) {
    const blob = new Blob([contenuto], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeFile;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function esportaBackupJSON() {
    const backup = { progetti, eventiPersonali, regoleDetrazioni, esportatoIl: new Date().toISOString() };
    scaricaFile(JSON.stringify(backup, null, 2), `serramenti-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
  }

  function csvEscape(val) {
    const s = val === null || val === undefined ? "" : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function esportaCSV() {
    const intestazione = ["Cliente", "Indirizzo", "Telefono", "Stato", "Data sopralluogo", "N. fori", "Totale preventivo (€)", "Data montaggio", "Data confermata", "Stato materiali", "Completato", "Note"];
    const righe = progetti.map((p) => {
      const calc = calcolaPreventivoProgetto(p);
      return [
        p.cliente.nome, p.cliente.indirizzo, p.cliente.telefono, p.stato, p.cliente.data,
        p.vani.length, calc.totale.toFixed(2), p.cantiere?.dataPrevista || "", p.cantiere?.dataConfermata ? "Sì" : "No",
        statoMaterialiAggregato(p.ordiniCategoria) || "Da ordinare", p.completato ? "Sì" : "No", p.noteRapide || "",
      ].map(csvEscape).join(",");
    });
    const csv = [intestazione.map(csvEscape).join(","), ...righe].join("\r\n");
    scaricaFile("\uFEFF" + csv, `serramenti-elenco-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8;");
  }

  const [importPreview, setImportPreview] = useState(null);
  const [importErrore, setImportErrore] = useState("");

  function leggiBackupPerImport(file) {
    setImportErrore("");
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.progetti)) throw new Error("formato non riconosciuto");
        setImportPreview(data);
      } catch (e) {
        setImportErrore("File non valido: non sembra un backup di questa app.");
      }
    };
    reader.onerror = () => setImportErrore("Impossibile leggere il file.");
    reader.readAsText(file);
  }

  function confermaImportBackup() {
    if (!importPreview) return;
    setProgetti(normalizeProgettiArray(importPreview.progetti));
    setEventiPersonali(importPreview.eventiPersonali || []);
    setRegoleDetrazioni(importPreview.regoleDetrazioni || regoleDetrazioneDefault());
    setOpenId(null);
    setImportPreview(null);
  }

  // setter compatibili con il vecchio stile setX((prev) => ...)
  const setCliente = (val) => updateProgetto(openId, (p) => ({ cliente: typeof val === "function" ? val(p.cliente) : val }));
  const setVani = (val) => updateProgetto(openId, (p) => ({ vani: typeof val === "function" ? val(p.vani) : val }));
  function aggiornaNotaVano(id, val) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, note: val } : v)));
  }
  async function aggiornaFotoVano(id, files) {
    const nuove = await Promise.all(Array.from(files).map((f) => compressImage(f)));
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, foto: [...(v.foto || []), ...nuove] } : v)));
  }
  function rimuoviFotoVano(id, idx) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, foto: v.foto.filter((_, i) => i !== idx) } : v)));
  }
  const setOrdiniCategoria = (val) => updateProgetto(openId, (p) => ({ ordiniCategoria: typeof val === "function" ? val(p.ordiniCategoria) : val }));
  const setMargine = (val) => updateProgetto(openId, (p) => ({ margine: typeof val === "function" ? val(p.margine) : val }));
  const setSconto = (val) => updateProgetto(openId, (p) => ({ sconto: typeof val === "function" ? val(p.sconto) : val }));
  const setPrezziMq = (val) => updateProgetto(openId, (p) => ({ prezziMq: { ...p.prezziMq, ...(typeof val === "function" ? val(p.prezziMq) : val) } }));
  const setCantiere = (val) => updateProgetto(openId, (p) => ({ cantiere: { ...p.cantiere, ...(typeof val === "function" ? val(p.cantiere) : val) } }));
  const setVociExtra = (val) => updateProgetto(openId, (p) => ({ vociExtra: typeof val === "function" ? val(p.vociExtra) : val }));
  const setVociOrdineExtra = (val) => updateProgetto(openId, (p) => ({ vociOrdineExtra: typeof val === "function" ? val(p.vociOrdineExtra) : val }));
  const setAllegati = (val) => updateProgetto(openId, (p) => ({ allegati: typeof val === "function" ? val(p.allegati) : val }));
  const setModoSopralluogo = (val) => updateProgetto(openId, { modoSopralluogo: val });
  const setNoteSopralluogo = (val) => updateProgetto(openId, { noteSopralluogo: val });
  const setPreventivoUfficiale = (val) => updateProgetto(openId, { preventivoUfficiale: val });
  const setCollaudo = (val) => updateProgetto(openId, (p) => ({ collaudo: { ...p.collaudo, ...(typeof val === "function" ? val(p.collaudo) : val) } }));

  const [condivisioneStato, setCondivisioneStato] = useState(""); // messaggio di stato per invio/verifica cliente

  // costruisce lo "snapshot" sicuro da condividere col cliente (niente margini, fornitori, note interne)
  function buildSnapshotCliente(p, mqCat, calcolo) {
    const margine = (parseFloat(p.margine) || 0) / 100;
    return {
      cliente: { nome: p.cliente.nome, indirizzo: p.cliente.indirizzo },
      fori: p.vani.map((v) => ({ numero: v.numero, ambiente: v.ambiente, categorie: categorieDiVano(v) })),
      preventivo: mqCat.filter((c) => c.valore > 0).map((c) => ({
        label: c.label, count: c.count,
        valore: c.valore, unit: c.unit,
        prezzoUnitario: (parseFloat(p.prezziMq?.[c.categoria]) || 0) * (1 + margine),
      })),
      vociExtra: (p.vociExtra || []).map((e) => ({ descrizione: e.descrizione, quantita: e.quantita, prezzoUnitario: e.prezzoUnitario })),
      scontoPercentuale: parseFloat(p.sconto) || 0,
      totaleLordo: calcolo.totaleLordo,
      totale: calcolo.totale,
      statoMateriali: statoMaterialiAggregato(p.ordiniCategoria),
      // stato materiali per categoria, senza esporre il nome del fornitore
      materialiPerCategoria: buildOrdineSections(p.vani || [], p.modoSopralluogo)
        .filter((g) => g.items.length > 0 || p.ordiniCategoria?.[g.categoria]?.fileOrdine || p.ordiniCategoria?.[g.categoria]?.flagMateriale)
        .map((g) => ({
          categoria: g.categoria,
          stato: p.ordiniCategoria?.[g.categoria]?.stato || "Da ordinare",
          dataArrivo: p.ordiniCategoria?.[g.categoria]?.dataArrivo || "",
        })),
      dataCantiere: p.cantiere?.dataPrevista || "",
      dataCantiereConfermata: !!p.cantiere?.dataConfermata,
      collaudoFatto: !!p.collaudo?.firma,
      // collaudo per posizione, con le foto caricate dai posatori
      collaudoPosizioni: p.vani.map((v) => ({
        numero: v.numero, ambiente: v.ambiente, categorie: categorieDiVano(v),
        note: v.noteMontaggio || "", foto: v.fotoCantiere || [], montato: v.montato,
      })),
      collaudoNomeCliente: p.collaudo?.nomeCliente || "",
      collaudoData: p.collaudo?.data || "",
      collaudoFirma: p.collaudo?.firma || null,
      preventivoCliente: p.preventivoCliente,
      preventivoUfficiale: p.preventivoUfficiale,
    };
  }

  // "impronta" dello snapshot per capire se ci sono modifiche non ancora condivise (esclude preventivoCliente,
  // che cambia per azione del cliente stesso — firma — non per modifiche nostre)
  function fingerprintSnapshot(snap) {
    return JSON.stringify({ ...snap, preventivoCliente: null });
  }

  async function condividiConCliente() {
    if (!progetto) return;
    let codice = progetto.codiceCliente;
    if (!codice) {
      codice = generaCodiceCliente();
      updateProgetto(openId, { codiceCliente: codice });
    }
    const snapshot = buildSnapshotCliente({ ...progetto, codiceCliente: codice }, mqPerCategoria, calcoloPreventivo);
    if (progetto.preventivoCliente.statoCliente === "Non inviato") {
      updateProgetto(openId, (p) => ({ preventivoCliente: { ...p.preventivoCliente, statoCliente: "Inviato" } }));
      snapshot.preventivoCliente = { ...progetto.preventivoCliente, statoCliente: "Inviato" };
    }
    try {
      // non sovrascrivere una firma che il cliente ha già dato (vive su Supabase, non ancora
      // arrivata nel nostro stato locale): se c'è, la preserviamo e la adottiamo anche qui
      const remoto = await storage.get(`cliente:${codice}`, true);
      if (remoto?.value) {
        const datiRemoti = JSON.parse(remoto.value);
        if (datiRemoti.preventivoCliente?.statoCliente === "Accettato" && snapshot.preventivoCliente?.statoCliente !== "Accettato") {
          snapshot.preventivoCliente = datiRemoti.preventivoCliente;
          updateProgetto(openId, (p) => ({ preventivoCliente: datiRemoti.preventivoCliente }));
        }
      }
      await storage.set(`cliente:${codice}`, JSON.stringify(snapshot), true);
      updateProgetto(openId, { ultimoSnapshotCondiviso: fingerprintSnapshot(snapshot) });
      setCondivisioneStato("Link aggiornato ✓");
    } catch (e) {
      setCondivisioneStato("Errore nel salvataggio condiviso, riprova.");
    }
  }

  async function verificaAccettazioneCliente() {
    if (!progetto?.codiceCliente) return;
    try {
      const res = await storage.get(`cliente:${progetto.codiceCliente}`, true);
      if (res?.value) {
        const dati = JSON.parse(res.value);
        if (dati.preventivoCliente) {
          updateProgetto(openId, (p) => ({ preventivoCliente: { ...p.preventivoCliente, ...dati.preventivoCliente } }));
        }
        setCondivisioneStato("Verificato ✓");
      }
    } catch (e) {
      setCondivisioneStato("Nessun dato trovato per questo link.");
    }
  }

  const [sincronizzazionePosatoriStato, setSincronizzazionePosatoriStato] = useState("");

  // snapshot per i posatori: riepilogo completo del sopralluogo + scheda cantiere/collaudo da compilare
  function buildSnapshotPosatori(p) {
    return {
      cliente: { nome: p.cliente.nome, indirizzo: p.cliente.indirizzo },
      noteSopralluogo: p.noteSopralluogo || "",
      modoSopralluogo: p.modoSopralluogo || "digitale",
      allegati: p.allegati || [],
      vani: p.vani,
      cantiere: p.cantiere,
      collaudo: p.collaudo,
      completatoDaPosatori: false,
    };
  }

  async function condividiConPosatori() {
    if (!progetto) return;
    let codice = progetto.codicePosatori;
    if (!codice) {
      codice = generaCodiceCliente();
      updateProgetto(openId, { codicePosatori: codice });
    }
    const snapshot = buildSnapshotPosatori({ ...progetto, codicePosatori: codice });
    try {
      // non perdere un "lavoro completato" segnato dai posatori nel frattempo, e non ancora arrivato qui
      const remoto = await storage.get(`posatori:${codice}`, true);
      if (remoto?.value) {
        const datiRemoti = JSON.parse(remoto.value);
        if (datiRemoti.completatoDaPosatori && !snapshot.completatoDaPosatori) {
          snapshot.completatoDaPosatori = true;
          toggleCompletatoSeNonGia(progetto.id);
        }
      }
      await storage.set(`posatori:${codice}`, JSON.stringify(snapshot), true);
      updateProgetto(openId, { ultimoSnapshotPosatoriCondiviso: JSON.stringify(snapshot) });
      setSincronizzazionePosatoriStato("Link aggiornato ✓");
    } catch (e) {
      setSincronizzazionePosatoriStato("Errore nel salvataggio condiviso, riprova.");
    }
  }

  async function verificaAggiornamentiPosatori() {
    if (!progetto?.codicePosatori) return;
    try {
      const res = await storage.get(`posatori:${progetto.codicePosatori}`, true);
      if (res?.value) {
        const dati = JSON.parse(res.value);
        updateProgetto(openId, (p) => ({
          vani: dati.vani || p.vani,
          cantiere: { ...p.cantiere, ...(dati.cantiere || {}) },
          collaudo: { ...p.collaudo, ...(dati.collaudo || {}) },
        }));
        if (dati.completatoDaPosatori) {
          toggleCompletatoSeNonGia(progetto.id);
        }
        setSincronizzazionePosatoriStato("Aggiornamenti ricevuti ✓");
      } else {
        setSincronizzazionePosatoriStato("Nessun dato trovato per questo link.");
      }
    } catch (e) {
      setSincronizzazionePosatoriStato("Nessun dato trovato per questo link.");
    }
  }

  // stessa logica già usata per il cliente: se il link posatori esiste ed è cambiato qualcosa
  // sul lato nostro (fori, cantiere, collaudo), lo ripubblichiamo da soli poco dopo l'ultima modifica
  const modifichePosatoriNonCondivise = useMemo(() => {
    if (!progetto?.codicePosatori) return false;
    const snap = buildSnapshotPosatori(progetto);
    return JSON.stringify(snap) !== progetto.ultimoSnapshotPosatoriCondiviso;
  }, [progetto]);
  useEffect(() => {
    if (!progetto?.codicePosatori || !modifichePosatoriNonCondivise) return;
    const t = setTimeout(() => { condividiConPosatori(); }, 2000);
    return () => clearTimeout(t);
  }, [modifichePosatoriNonCondivise, progetto?.codicePosatori]);

  // e viceversa: mentre il progetto è aperto, controlliamo ogni 20 secondi se i posatori
  // hanno aggiornato qualcosa dal loro link (foto, fori montati, collaudo, completamento)
  useEffect(() => {
    if (!progetto?.codicePosatori) return;
    const interval = setInterval(() => { verificaAggiornamentiPosatori(); }, 20000);
    return () => clearInterval(interval);
  }, [progetto?.codicePosatori]);

  const [printFiltro, setPrintFiltro] = useState(null);
  useEffect(() => {
    if (printFiltro) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintFiltro(null)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printFiltro]);

  const [printSoloVendita, setPrintSoloVendita] = useState(false);
  useEffect(() => {
    if (printSoloVendita) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloVendita(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloVendita]);

  const [printSoloCollaudo, setPrintSoloCollaudo] = useState(false);
  useEffect(() => {
    if (printSoloCollaudo) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloCollaudo(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloCollaudo]);

  const [printSoloRiepilogo, setPrintSoloRiepilogo] = useState(false);
  useEffect(() => {
    if (printSoloRiepilogo) {
      const t = setTimeout(() => { apriPdfDaStampa().finally(() => setPrintSoloRiepilogo(false)); }, 60);
      return () => clearTimeout(t);
    }
  }, [printSoloRiepilogo]);

  const mqPerCategoria = useMemo(() => (progetto ? calcolaQuantitaPerCategoria(progetto.vani) : []), [progetto]);
  const calcoloPreventivo = useMemo(() => {
    if (!progetto) return calcolaPreventivoProgetto(emptyProgetto());
    return calcolaPreventivoProgetto(progetto);
  }, [progetto]);
  const totale = calcoloPreventivo.totale;

  const modificheNonCondivise = useMemo(() => {
    if (!progetto?.codiceCliente) return false;
    const snap = buildSnapshotCliente(progetto, mqPerCategoria, calcoloPreventivo);
    return fingerprintSnapshot(snap) !== progetto.ultimoSnapshotCondiviso;
  }, [progetto, mqPerCategoria, calcoloPreventivo]);

  // sincronizzazione automatica col cliente: se il link esiste già ed è cambiato qualcosa,
  // ripubblica da sola qualche secondo dopo l'ultima modifica (niente da premere)
  useEffect(() => {
    if (!progetto?.codiceCliente || !modificheNonCondivise) return;
    const t = setTimeout(() => {
      condividiConCliente();
    }, 2000);
    return () => clearTimeout(t);
  }, [modificheNonCondivise, progetto?.codiceCliente]);

  function saveVano(v) {
    setVani((prev) => {
      const exists = prev.some((p) => p.id === v.id);
      return exists ? prev.map((p) => (p.id === v.id ? v : p)) : [...prev, v];
    });
    setEditing(null);
  }
  function removeVano(id) {
    setVani((prev) => prev.filter((v) => v.id !== id));
  }

  if (!loaded) {
    return (
      <div style={{ background: C.bg, height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", color: C.textDim }}>
        <Loader2 size={20} style={{ marginRight: 8 }} /> Caricamento…
      </div>
    );
  }

  const confermato = progetto?.stato === "Confermato";

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: "Inter", color: C.text }}>
      <style>{`
        ${FONT_IMPORT}
        * { box-sizing: border-box; }
        input::placeholder, textarea::placeholder { color: #6b7075; }
        input:focus, textarea:focus, select:focus { border-color: ${C.brass} !important; }
        @media print {
          body { background: white !important; }
          .no-print { display: none !important; }
          .print-area { display: block !important; background: white !important; color: black !important; }
        }
        .print-area { display: none; }
      `}</style>

      <header className="no-print" style={{ borderBottom: `1px solid ${C.border}`, padding: "16px 20px", display: "flex", alignItems: "center", gap: 12 }}>
        <button
          onClick={() => setOpenId(null)}
          title="Area personale"
          style={{
            background: !progetto ? C.brass : C.surface2,
            border: `1px solid ${!progetto ? C.brass : C.border}`,
            borderRadius: 8, width: 34, height: 34, display: "flex", alignItems: "center", justifyContent: "center",
            color: !progetto ? C.bg : C.text, cursor: "pointer", flexShrink: 0,
          }}
        >
          <HomeIcon size={16} />
        </button>
        <div style={{ width: 34, height: 34, borderRadius: 8, background: C.brass, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Ruler size={18} color={C.bg} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "Oswald", fontSize: 18, fontWeight: 600, letterSpacing: "0.02em" }}>
            {progetto ? (progetto.cliente.nome || "Nuovo sopralluogo") : "SERRAMENTI · CANTIERE"}
          </div>
          <div style={{ fontSize: 11, color: C.textDim, fontFamily: "IBM Plex Mono" }}>
            {progetto ? `${progetto.vani.length} fori rilevati` : `${progetti.length} sopralluoghi salvati`}
          </div>
        </div>
        {progetto && <StatoBadge stato={progetto.stato} />}
        <button onClick={() => setMostraImpostazioni(true)} title="Impostazioni misure e detrazioni" style={{
          background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, width: 34, height: 34,
          display: "flex", alignItems: "center", justifyContent: "center", color: C.text, cursor: "pointer", flexShrink: 0,
        }}>
          <Settings size={16} />
        </button>
      </header>

      {mostraImpostazioni && (
        <ImpostazioniDetrazioni
          regole={regoleDetrazioni} setRegole={setRegoleDetrazioni}
          onChiudi={() => setMostraImpostazioni(false)}
          onEsportaBackup={esportaBackupJSON}
          onEsportaCSV={esportaCSV}
          onImportaFile={leggiBackupPerImport}
          importPreview={importPreview}
          importErrore={importErrore}
          onConfermaImport={confermaImportBackup}
          onAnnullaImport={() => { setImportPreview(null); setImportErrore(""); }}
          numeroProgettiAttuali={progetti.length}
        />
      )}

      {!progetto ? (
        <Home progetti={progetti} apri={apriProgetto} nuovo={nuovoProgetto} elimina={eliminaProgetto} toggleConferma={toggleConferma} aggiornaNoteRapide={aggiornaNoteRapide} toggleCompletato={toggleCompletato} eventiPersonali={eventiPersonali} setEventiPersonali={setEventiPersonali} view={homeView} setView={setHomeView} nuovoConCliente={nuovoProgettoConCliente} />
      ) : (
        <>
          <nav className="no-print" style={{ display: "flex", overflowX: "auto", borderBottom: `1px solid ${C.border}`, background: C.surface }}>
            <TabButton active={tab === "sopralluogo"} onClick={() => setTab("sopralluogo")} icon={ClipboardList}>Sopralluogo</TabButton>
            <TabButton active={tab === "preventivo"} onClick={() => setTab("preventivo")} icon={Building2}>Preventivi</TabButton>
            <TabButton active={tab === "ordine"} onClick={() => confermato && setTab("ordine")} icon={Package} locked={!confermato}>Ordine fornitore</TabButton>
            <TabButton active={tab === "materiali"} onClick={() => confermato && setTab("materiali")} icon={Truck} locked={!confermato}>Stato ordini</TabButton>
            <TabButton active={tab === "cantiere"} onClick={() => confermato && setTab("cantiere")} icon={HardHat} locked={!confermato}>Cantiere</TabButton>
          </nav>

          <main className="no-print" style={{ padding: 20, maxWidth: 900, margin: "0 auto" }}>
            {tab === "sopralluogo" && (
              <SopralluogoTab
                cliente={progetto.cliente} setCliente={setCliente}
                vani={progetto.vani} editing={editing} setEditing={setEditing}
                saveVano={saveVano} removeVano={removeVano}
                stato={progetto.stato}
                onSalvaSopralluogo={() => setOpenId(null)}
                onCreaPreventivo={() => setTab("preventivo")}
                regoleDetrazioni={regoleDetrazioni}
                onRiportaInBozza={() => toggleConferma(progetto.id)}
                noteSopralluogo={progetto.noteSopralluogo}
                setNoteSopralluogo={setNoteSopralluogo}
                allegati={progetto.allegati}
                setAllegati={setAllegati}
                aggiornaNotaVano={aggiornaNotaVano}
                modoSopralluogo={progetto.modoSopralluogo}
                setModoSopralluogo={setModoSopralluogo}
                aggiornaFotoVano={aggiornaFotoVano}
                rimuoviFotoVano={rimuoviFotoVano}
              />
            )}
            {tab === "preventivo" && (
              <PreventivoTab cliente={progetto.cliente} mqPerCategoria={mqPerCategoria} prezziMq={progetto.prezziMq} setPrezziMq={setPrezziMq} margine={progetto.margine} setMargine={setMargine} sconto={progetto.sconto} setSconto={setSconto} vociExtra={progetto.vociExtra} setVociExtra={setVociExtra} calcolo={calcoloPreventivo} codiceCliente={progetto.codiceCliente} preventivoCliente={progetto.preventivoCliente} onCondividi={condividiConCliente} onVerifica={verificaAccettazioneCliente} condivisioneStato={condivisioneStato} onStampaCliente={() => setPrintSoloVendita(true)} onSalvaSopralluogo={() => setOpenId(null)} preventivoUfficiale={progetto.preventivoUfficiale} setPreventivoUfficiale={setPreventivoUfficiale} modificheNonCondivise={modificheNonCondivise} modoSopralluogo={progetto.modoSopralluogo} />
            )}
            {confermato && tab === "ordine" && <OrdineTab vani={progetto.vani} cliente={progetto.cliente} ordiniCategoria={progetto.ordiniCategoria} setOrdiniCategoria={setOrdiniCategoria} onStampaCategoria={setPrintFiltro} vociOrdineExtra={progetto.vociOrdineExtra} setVociOrdineExtra={setVociOrdineExtra} onSalva={() => setOpenId(null)} modoSopralluogo={progetto.modoSopralluogo} />}
            {confermato && tab === "materiali" && <MaterialiTab vani={progetto.vani} ordiniCategoria={progetto.ordiniCategoria} setOrdiniCategoria={setOrdiniCategoria} onSalva={() => setOpenId(null)} modoSopralluogo={progetto.modoSopralluogo} />}
            {confermato && tab === "cantiere" && <CantiereTab vani={progetto.vani} setVani={setVani} cantiere={progetto.cantiere} setCantiere={setCantiere} collaudo={progetto.collaudo} setCollaudo={setCollaudo} onSalva={() => setOpenId(null)} onStampaCollaudo={() => setPrintSoloCollaudo(true)} onStampaRiepilogo={() => setPrintSoloRiepilogo(true)} onLavoroCompletato={() => toggleCompletatoSeNonGia(progetto.id)} codicePosatori={progetto.codicePosatori} onCondividiPosatori={condividiConPosatori} onVerificaPosatori={verificaAggiornamentiPosatori} sincronizzazionePosatoriStato={sincronizzazionePosatoriStato} modoSopralluogo={progetto.modoSopralluogo} allegati={progetto.allegati} noteSopralluogo={progetto.noteSopralluogo} />}
          </main>

          <PrintDoc tab={tab} cliente={progetto.cliente} vani={progetto.vani} ordiniCategoria={progetto.ordiniCategoria} vociOrdineExtra={progetto.vociOrdineExtra} mqPerCategoria={mqPerCategoria} prezziMq={progetto.prezziMq} vociExtra={progetto.vociExtra} margine={progetto.margine} sconto={progetto.sconto} calcolo={calcoloPreventivo} totale={totale} cantiere={progetto.cantiere} collaudo={progetto.collaudo} soloCategoria={printFiltro} soloVendita={printSoloVendita} soloCollaudo={printSoloCollaudo} soloRiepilogo={printSoloRiepilogo} modoSopralluogo={progetto.modoSopralluogo} allegati={progetto.allegati} noteSopralluogo={progetto.noteSopralluogo} />
        </>
      )}
    </div>
  );
}

// ---------- Home: elenco sopralluoghi ----------
function Home({ progetti, apri, nuovo, elimina, toggleConferma, aggiornaNoteRapide, toggleCompletato, eventiPersonali, setEventiPersonali, view, setView, nuovoConCliente }) {
  const [ricerca, setRicerca] = useState("");
  const corrisponde = (p) => {
    if (!ricerca.trim()) return true;
    const q = ricerca.toLowerCase();
    return (p.cliente.nome || "").toLowerCase().includes(q) || (p.cliente.indirizzo || "").toLowerCase().includes(q);
  };

  const bozze = progetti.filter((p) => p.stato !== "Confermato").length;
  const confermati = progetti.filter((p) => p.stato === "Confermato" && !p.completato).length;
  const completati = progetti.filter((p) => p.stato === "Confermato" && p.completato).length;
  const totVani = progetti.reduce((s, p) => s + p.vani.length, 0);

  const listaBozze = progetti.filter((p) => p.stato !== "Confermato" && corrisponde(p));
  const listaLavori = progetti
    .filter((p) => p.stato === "Confermato" && !p.completato && corrisponde(p))
    .sort((a, b) => {
      const da = a.cantiere?.dataPrevista, db = b.cantiere?.dataPrevista;
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return da.localeCompare(db);
    });
  const listaCompletati = progetti
    .filter((p) => p.stato === "Confermato" && p.completato && corrisponde(p))
    .sort((a, b) => (b.completatoIl || b.collaudo?.data || "").localeCompare(a.completatoIl || a.collaudo?.data || ""));

  const COLORE_MATERIALI = { "Da ordinare": C.red, "Ordinato": C.brass, "Consegnato": C.green };

  return (
    <main className="no-print" style={{ padding: 20, maxWidth: 900, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.04em", color: C.brass, margin: 0 }}>Area personale</h2>
        {view === "bozze" && (
          <button onClick={nuovo} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, color: C.bg, border: "none", borderRadius: 6, padding: "8px 12px", fontFamily: "Oswald", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
            <Plus size={15} /> Nuovo sopralluogo
          </button>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 20 }}>
        {[
          ["agenda", "Agenda", CalendarDays],
          ["bozze", "Sopralluoghi effettuati", ClipboardList],
          ["lavori", "Lavori confermati", HardHat],
          ["completati", "Completati", ShieldCheck],
          ["documenti", "Documenti", FileText],
        ].map(([key, label, Icon]) => (
          <button key={key} onClick={() => setView(key)} style={{
            padding: "10px 14px", background: view === key ? C.surface2 : "none",
            border: "none", borderLeft: view === key ? `3px solid ${C.brass}` : "3px solid transparent",
            color: view === key ? C.text : C.textDim, fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em", cursor: "pointer",
            display: "flex", alignItems: "center", gap: 8, borderRadius: 4, textAlign: "left",
          }}><Icon size={15} /> {label}</button>
        ))}
      </div>

      {view !== "agenda" && view !== "documenti" && (
        <div style={{ marginBottom: 16, position: "relative" }}>
          <input
            value={ricerca}
            onChange={(e) => setRicerca(e.target.value)}
            placeholder="Cerca per cliente o indirizzo..."
            style={{ ...inputStyle, width: "100%", paddingLeft: 34 }}
          />
          <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: C.textDim, fontSize: 14 }}>⌕</span>
          {ricerca && (
            <button onClick={() => setRicerca("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: C.textDim, cursor: "pointer", fontSize: 14 }}>×</button>
          )}
        </div>
      )}

      {view === "bozze" && (
        listaBozze.length === 0 ? (
          <div style={{ color: C.textDim, fontSize: 13, padding: 30, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
            {ricerca ? "Nessun risultato per questa ricerca." : "Nessun sopralluogo in bozza. Creane uno per iniziare."}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {listaBozze.map((p) => (
              <div key={p.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, cursor: "pointer", minWidth: 180 }} onClick={() => apri(p.id)}>
                    <div style={{ fontFamily: "Oswald", fontSize: 16, fontWeight: 600 }}>{p.cliente.nome || "Cliente da definire"}</div>
                    <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono", marginTop: 2 }}>
                      {p.cliente.indirizzo || "indirizzo n/d"} {p.cliente.data ? `· ${p.cliente.data}` : ""} · {p.vani.length} fori
                    </div>
                  </div>
                  <StatoBadge stato={p.stato} />
                  <button onClick={() => toggleConferma(p.id)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>
                    Conferma
                  </button>
                  <button onClick={() => apri(p.id)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>Apri</button>
                  <button onClick={() => elimina(p.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={14} /></button>
                </div>
                <input
                  value={p.noteRapide || ""}
                  onChange={(e) => aggiornaNoteRapide(p.id, e.target.value)}
                  placeholder="Note veloci... es. da risentire"
                  style={{ ...inputStyle, fontSize: 12, padding: "6px 10px" }}
                />
              </div>
            ))}
          </div>
        )
      )}

      {view === "lavori" && (
        listaLavori.length === 0 ? (
          <div style={{ color: C.textDim, fontSize: 13, padding: 30, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
            {ricerca ? "Nessun risultato per questa ricerca." : "Nessun lavoro confermato al momento."}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {listaLavori.map((p) => {
              const statoMat = statoMaterialiAggregato(p.ordiniCategoria);
              const daOrdinare = haCategorieDaOrdinare(p);
              return (
                <div key={p.id} style={{ background: C.surface, border: `1px solid ${daOrdinare ? C.red : C.border}`, borderRadius: 10, padding: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", cursor: "pointer" }} onClick={() => apri(p.id)}>
                  <div style={{ width: 10, height: 10, borderRadius: "50%", background: daOrdinare ? C.red : (COLORE_MATERIALI[statoMat] || C.border), flexShrink: 0 }} title={statoMat || "Materiali non ancora ordinati"} />
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontFamily: "Oswald", fontSize: 16, fontWeight: 600 }}>{p.cliente.nome || "Cliente da definire"}</div>
                    <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono", marginTop: 2 }}>
                      {p.cliente.indirizzo || "indirizzo n/d"} · {p.vani.length} fori · Materiali: {daOrdinare ? <span style={{ color: C.red }}>da ordinare</span> : (statoMat || "—")}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", fontSize: 12, color: C.textDim }}>
                    <div style={{ fontFamily: "Oswald", color: C.brass }}>{p.cantiere?.dataPrevista || "Data da definire"}</div>
                    <div>montaggio</div>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); toggleCompletato(p.id); }} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.green}`, color: C.green, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>
                    <CheckCircle2 size={14} /> Segna completato
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); elimina(p.id); }} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={14} /></button>
                </div>
              );
            })}
          </div>
        )
      )}

      {view === "completati" && (
        listaCompletati.length === 0 ? (
          <div style={{ color: C.textDim, fontSize: 13, padding: 30, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
            {ricerca ? "Nessun risultato per questa ricerca." : "Nessun lavoro completato ancora."}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {listaCompletati.map((p) => (
              <div key={p.id} style={{ background: C.surface, border: `1px solid ${C.green}`, borderRadius: 10, padding: 14, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", cursor: "pointer" }} onClick={() => apri(p.id)}>
                <ShieldCheck size={18} color={C.green} style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontFamily: "Oswald", fontSize: 16, fontWeight: 600 }}>{p.cliente.nome || "Cliente da definire"}</div>
                  <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono", marginTop: 2 }}>
                    {p.cliente.indirizzo || "indirizzo n/d"} · {p.vani.length} fori · Collaudo: {p.collaudo?.data || "—"}
                  </div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); toggleCompletato(p.id); }} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>
                  <ArrowLeft size={14} /> Da completare
                </button>
                <button onClick={(e) => { e.stopPropagation(); elimina(p.id); }} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )
      )}

      {view === "documenti" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: C.textDim, marginBottom: 4 }}>
            Modello del quaderno di posa cartaceo, da stampare e portare in cantiere per il sopralluogo.
          </div>
          {[
            {
              nome: "Quaderno di posa — versione snella",
              desc: "Pagina cantiere unica per le finiture comuni + 2 fori per pagina. Compatta, adatta a cantieri con molte aperture.",
              file: "/fenstra-quaderno-di-posa-snella.pdf",
            },
          ].map((doc) => (
            <div key={doc.file} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ width: 40, height: 40, borderRadius: 8, background: C.surface2, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <FileText size={18} color={C.brass} />
              </div>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontFamily: "Oswald", fontSize: 14, fontWeight: 600 }}>{doc.nome}</div>
                <div style={{ fontSize: 11, color: C.textDim, marginTop: 2 }}>{doc.desc}</div>
              </div>
              <a
                href={doc.file}
                download
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", fontSize: 12, cursor: "pointer", textDecoration: "none", flexShrink: 0 }}
              >
                <Download size={14} /> Scarica PDF
              </a>
            </div>
          ))}
        </div>
      )}

      {view === "agenda" && (
        <AgendaTab progetti={progetti} eventiPersonali={eventiPersonali} setEventiPersonali={setEventiPersonali} nuovoConCliente={nuovoConCliente} />
      )}
    </main>
  );
}

function AgendaTab({ progetti, eventiPersonali, setEventiPersonali, nuovoConCliente }) {
  const TIPO_COLORI = { Montaggio: C.red, Appuntamento: C.blue };
  const [filtroTipi, setFiltroTipi] = useState([]);
  const [filtroCliente, setFiltroCliente] = useState("");
  const [editingIds, setEditingIds] = useState([]);

  const eventiAuto = [];
  progetti.forEach((p) => {
    if (p.cantiere?.dataPrevista && !p.completato) {
      eventiAuto.push({
        id: `cantiere-${p.id}`, data: p.cantiere.dataPrevista, ora: "", indirizzo: p.cliente.indirizzo || "",
        titolo: `Montaggio — ${p.cliente.nome || "cliente"}`, cliente: p.cliente.nome || "",
        note: p.cantiere.posatori ? `Posatori: ${p.cantiere.posatori}` : "",
        tipo: "Montaggio", auto: true,
      });
    }
  });

  const tuttiBase = [...eventiAuto, ...(eventiPersonali || []).map((e) => ({ ...e, tipo: "Appuntamento", auto: false }))]
    .filter((e) => e.data)
    .sort((a, b) => (a.data + (a.ora || "")).localeCompare(b.data + (b.ora || "")));

  const tutti = tuttiBase.filter((e) => {
    const passaTipo = filtroTipi.length === 0 || filtroTipi.includes(e.tipo);
    const passaCliente = !filtroCliente || (e.cliente || e.titolo || "").toLowerCase().includes(filtroCliente.toLowerCase());
    return passaTipo && passaCliente;
  });

  function toggleFiltroTipo(tipo) {
    setFiltroTipi((prev) => (prev.includes(tipo) ? prev.filter((t) => t !== tipo) : [...prev, tipo]));
  }

  function addEvento() {
    const id = crypto.randomUUID();
    setEventiPersonali((prev) => [...prev, { id, titolo: "Sopralluogo", cliente: "", telefono: "", data: "", ora: "", indirizzo: "", note: "" }]);
    setEditingIds((prev) => [...prev, id]);
  }
  function updEvento(id, patch) {
    setEventiPersonali((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }
  function removeEvento(id) {
    setEventiPersonali((prev) => prev.filter((e) => e.id !== id));
    setEditingIds((prev) => prev.filter((eid) => eid !== id));
  }
  function apriModifica(id) {
    setEditingIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }
  function chiudiModifica(id) {
    setEditingIds((prev) => prev.filter((eid) => eid !== id));
  }
  function creaSopralluogo(e) {
    nuovoConCliente({ nome: e.cliente || e.titolo || "", indirizzo: e.indirizzo || "", telefono: e.telefono || "", data: e.data || "" });
    if (!e.auto) removeEvento(e.id);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.textDim, margin: 0 }}>Appuntamenti personali</h3>
          <button onClick={addEvento} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }}>
            <Plus size={13} /> Aggiungi
          </button>
        </div>
        {(!eventiPersonali || eventiPersonali.length === 0) ? (
          <div style={{ color: C.textDim, fontSize: 12, padding: 14, border: `1px dashed ${C.border}`, borderRadius: 8 }}>Nessun appuntamento personale aggiunto.</div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {eventiPersonali.map((e) => {
              const inModifica = editingIds.includes(e.id);
              if (!inModifica) {
                return (
                  <div key={e.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div style={{ fontFamily: "Oswald", fontSize: 14 }}>{e.titolo || "(senza titolo)"}{e.cliente ? ` — ${e.cliente}` : ""}</div>
                      <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono", marginTop: 2 }}>
                        {e.data || "data n/d"}{e.ora ? ` · ${e.ora}` : ""}{e.indirizzo ? ` · ${e.indirizzo}` : ""}
                      </div>
                    </div>
                    <button onClick={() => apriModifica(e.id)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>Modifica</button>
                    <button onClick={() => removeEvento(e.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={13} /></button>
                  </div>
                );
              }
              return (
                <div key={e.id} style={{ background: C.surface2, border: `1px solid ${C.brassDim}`, borderRadius: 10, padding: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <Field label="Titolo appuntamento">
                      <input style={inputStyle} value={e.titolo} onChange={(ev) => updEvento(e.id, { titolo: ev.target.value })} placeholder="Es. Sopralluogo, riunione..." />
                    </Field>
                    <Field label="Cliente">
                      <input style={inputStyle} value={e.cliente || ""} onChange={(ev) => updEvento(e.id, { cliente: ev.target.value })} placeholder="Nome cliente" />
                    </Field>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <Field label="Telefono">
                      <input style={inputStyle} value={e.telefono || ""} onChange={(ev) => updEvento(e.id, { telefono: ev.target.value })} placeholder="333 1234567" />
                    </Field>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <Field label="Data">
                      <input type="date" style={inputStyle} value={e.data} onChange={(ev) => updEvento(e.id, { data: ev.target.value })} />
                    </Field>
                    <Field label="Ora">
                      <input type="time" style={inputStyle} value={e.ora || ""} onChange={(ev) => updEvento(e.id, { ora: ev.target.value })} />
                    </Field>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <Field label="Indirizzo">
                      <input style={inputStyle} value={e.indirizzo || ""} onChange={(ev) => updEvento(e.id, { indirizzo: ev.target.value })} placeholder="Via, città" />
                    </Field>
                    <Field label="Note">
                      <input style={inputStyle} value={e.note} onChange={(ev) => updEvento(e.id, { note: ev.target.value })} placeholder="Note" />
                    </Field>
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button onClick={() => removeEvento(e.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                      <Trash2 size={13} /> Elimina
                    </button>
                    <button onClick={() => chiudiModifica(e.id)} style={{ background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "6px 14px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }}>
                      Salva
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div style={{ display: "flex", gap: 14, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.textDim, margin: 0 }}>Prossime scadenze</h3>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {Object.entries(TIPO_COLORI).map(([tipo, colore]) => {
              const attivo = filtroTipi.includes(tipo);
              return (
                <button key={tipo} onClick={() => toggleFiltroTipo(tipo)} style={{
                  display: "flex", alignItems: "center", gap: 5, fontSize: 11, cursor: "pointer",
                  background: attivo ? colore : "transparent", color: attivo ? C.bg : C.textDim,
                  border: `1px solid ${colore}`, borderRadius: 20, padding: "3px 10px",
                }}>
                  <span style={{ width: 7, height: 7, borderRadius: "50%", background: attivo ? C.bg : colore, display: "inline-block" }} /> {tipo}
                </button>
              );
            })}
          </div>
          <input
            style={{ ...inputStyle, width: 180 }}
            value={filtroCliente}
            onChange={(e) => setFiltroCliente(e.target.value)}
            placeholder="Filtra per cliente..."
          />
        </div>
        {tutti.length === 0 ? (
          <div style={{ color: C.textDim, fontSize: 12, padding: 14, border: `1px dashed ${C.border}`, borderRadius: 8 }}>
            Nessuna scadenza corrispondente ai filtri.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {tutti.map((e) => {
              const colore = TIPO_COLORI[e.tipo] || C.brass;
              const link = gcalLink(e.titolo, e.data, [e.note, e.indirizzo].filter(Boolean).join(" — "), e.ora, e.indirizzo);
              return (
                <div key={e.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderLeft: `3px solid ${colore}`, borderRadius: 10, padding: 12, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ fontFamily: "IBM Plex Mono", fontSize: 12, color: C.brass, minWidth: 110 }}>
                    {e.data}{e.ora ? ` · ${e.ora}` : ""}
                  </div>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontFamily: "Oswald", fontSize: 14 }}>{e.titolo || "(senza titolo)"}</div>
                    {e.cliente && <div style={{ fontSize: 12, color: C.textDim }}>Cliente: {e.cliente}{e.telefono ? ` · ${e.telefono}` : ""}</div>}
                    {e.indirizzo && <div style={{ fontSize: 12, color: C.textDim }}>{e.indirizzo}</div>}
                    {e.note && <div style={{ fontSize: 12, color: C.textDim }}>{e.note}</div>}
                  </div>
                  <Chip color={colore}>{e.tipo}</Chip>
                  {e.tipo === "Appuntamento" && (
                    <button onClick={() => creaSopralluogo(e)} style={{
                      display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none",
                      color: C.bg, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer", fontFamily: "Oswald", fontWeight: 600,
                    }}>
                      <Plus size={13} /> Crea sopralluogo
                    </button>
                  )}
                  {link && (
                    <a href={link} target="_blank" rel="noopener noreferrer" style={{
                      display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`,
                      color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, textDecoration: "none",
                    }}>
                      <CalendarPlus size={13} /> Google Calendar
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ---------- Sopralluogo ----------
function SopralluogoTab({ cliente, setCliente, vani, editing, setEditing, saveVano, removeVano, stato, onSalvaSopralluogo, onCreaPreventivo, regoleDetrazioni, onRiportaInBozza, noteSopralluogo, setNoteSopralluogo, allegati, setAllegati, aggiornaNotaVano, modoSopralluogo, setModoSopralluogo, aggiornaFotoVano, rimuoviFotoVano }) {
  const [uploadingFotoVano, setUploadingFotoVano] = useState(null); // id del vano in caricamento
  async function handleFotoVano(id, files) {
    setUploadingFotoVano(id);
    try {
      await aggiornaFotoVano(id, files);
    } finally {
      setUploadingFotoVano(null);
    }
  }
  function nuovoForoSoloFoto() {
    saveVano({ ...emptyVano(), numero: `Foro ${vani.length + 1}` });
  }
  const [uploadingAllegato, setUploadingAllegato] = useState(false);
  async function handleAllegati(files) {
    setUploadingAllegato(true);
    try {
      const nuovi = await Promise.all(Array.from(files).map((f) => leggiAllegato(f)));
      setAllegati((prev) => [...(prev || []), ...nuovi]);
    } finally {
      setUploadingAllegato(false);
    }
  }
  function removeAllegato(id) {
    setAllegati((prev) => prev.filter((a) => a.id !== id));
  }
  const form = editing || null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.04em", color: C.brass, margin: "0 0 12px" }}>Dati cliente / cantiere</h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label="Cliente"><input style={inputStyle} value={cliente.nome} onChange={(e) => setCliente({ ...cliente, nome: e.target.value })} placeholder="Rossi Mario" /></Field>
          <Field label="Telefono"><input style={inputStyle} value={cliente.telefono} onChange={(e) => setCliente({ ...cliente, telefono: e.target.value })} placeholder="333 1234567" /></Field>
          <Field label="Indirizzo cantiere"><input style={inputStyle} value={cliente.indirizzo} onChange={(e) => setCliente({ ...cliente, indirizzo: e.target.value })} placeholder="Via Roma 12, Milano" /></Field>
          <Field label="Data sopralluogo"><input type="date" style={inputStyle} value={cliente.data} onChange={(e) => setCliente({ ...cliente, data: e.target.value })} /></Field>
        </div>
      </section>

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.04em", color: C.brass, margin: "0 0 12px" }}>Modalità sopralluogo</h2>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            onClick={() => setModoSopralluogo("digitale")}
            style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              background: modoSopralluogo !== "cartaceo" ? C.brass : C.surface2,
              border: `1px solid ${modoSopralluogo !== "cartaceo" ? C.brass : C.border}`,
              color: modoSopralluogo !== "cartaceo" ? C.bg : C.text,
              borderRadius: 8, padding: "12px 14px", cursor: "pointer",
              fontFamily: "Oswald", fontWeight: 600, fontSize: 13,
            }}
          >
            <Monitor size={16} /> Digitale
          </button>
          <button
            onClick={() => setModoSopralluogo("cartaceo")}
            style={{
              flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              background: modoSopralluogo === "cartaceo" ? C.brass : C.surface2,
              border: `1px solid ${modoSopralluogo === "cartaceo" ? C.brass : C.border}`,
              color: modoSopralluogo === "cartaceo" ? C.bg : C.text,
              borderRadius: 8, padding: "12px 14px", cursor: "pointer",
              fontFamily: "Oswald", fontWeight: 600, fontSize: 13,
            }}
          >
            <FileText size={16} /> Cartaceo
          </button>
        </div>
        <div style={{ fontSize: 11, color: C.textDim, marginTop: 10 }}>
          {modoSopralluogo === "cartaceo"
            ? "Hai compilato il quaderno di posa a mano. Carica qui le foto del quaderno; puoi comunque aggiungere i singoli fori qui sotto, ciascuno con le proprie foto."
            : "Compili i dati direttamente nell'app, foro per foro, come qui sotto."}
        </div>

        {modoSopralluogo === "cartaceo" && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${C.border}` }}>
            <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em", color: C.text, marginBottom: 4 }}>Quaderno di posa cartaceo</div>
            <div style={{ fontSize: 11, color: C.textDim, marginBottom: 10 }}>Fotografa ogni pagina del quaderno compilato (una foto per pagina, buona luce, mire agli angoli visibili).</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(allegati || []).map((a) => (
                <div key={a.id} style={{ position: "relative", width: 70, textAlign: "center" }}>
                  {a.immagine ? (
                    <img src={a.dati} alt={a.nome} style={{ width: 70, height: 70, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                  ) : (
                    <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(a); }} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 70, height: 70, borderRadius: 6, border: `1px solid ${C.border}`, color: C.textDim, textDecoration: "none", cursor: "pointer" }}>
                      <ImagePlus size={20} />
                    </a>
                  )}
                  <div style={{ fontSize: 9, color: C.textDim, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.nome}</div>
                  <button onClick={() => removeAllegato(a.id)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 16, height: 16, color: "white", cursor: "pointer", fontSize: 10, lineHeight: "16px" }}>×</button>
                </div>
              ))}
              <label style={{
                width: 70, height: 70, border: `1px dashed ${C.brass}`, borderRadius: 6, display: "flex",
                flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.brass, gap: 4,
              }}>
                {uploadingAllegato ? <Loader2 size={16} /> : <Plus size={16} />}
                <span style={{ fontSize: 9 }}>Aggiungi</span>
                <input type="file" accept="image/*,.pdf" multiple capture="environment" onChange={(e) => { handleAllegati(e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
              </label>
            </div>
          </div>
        )}
      </section>

      {modoSopralluogo === "cartaceo" ? (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.04em", color: C.brass, margin: 0 }}>Foto fori</h2>
            <button onClick={nuovoForoSoloFoto} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, color: C.bg, border: "none", borderRadius: 6, padding: "8px 12px", fontFamily: "Oswald", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
              <Plus size={15} /> Aggiungi foro
            </button>
          </div>
          <div style={{ fontSize: 11, color: C.textDim, marginTop: -6, marginBottom: 12 }}>
            Un riquadro per foro, solo foto — i dettagli tecnici arrivano dal quaderno cartaceo caricato sopra.
          </div>

          {vani.length === 0 && (
            <div style={{ color: C.textDim, fontSize: 13, padding: 20, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
              Nessun foro ancora. Aggiungine uno per caricare le foto.
            </div>
          )}

          <div style={{ display: "grid", gap: 10 }}>
            {vani.map((v) => (
              <div key={v.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div style={{ fontFamily: "Oswald", fontSize: 15, fontWeight: 600 }}>{v.numero || "—"}</div>
                  <button onClick={() => removeVano(v.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={14} /></button>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {(v.foto || []).map((f, i) => (
                    <div key={i} style={{ position: "relative", width: 70, height: 70 }}>
                      <img src={f} alt={`foto ${i + 1}`} style={{ width: 70, height: 70, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                      <button onClick={() => rimuoviFotoVano(v.id, i)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 16, height: 16, color: "white", cursor: "pointer", fontSize: 10, lineHeight: "16px" }}>×</button>
                    </div>
                  ))}
                  <label style={{
                    width: 70, height: 70, border: `1px dashed ${C.brass}`, borderRadius: 6, display: "flex",
                    flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.brass, gap: 4,
                  }}>
                    {uploadingFotoVano === v.id ? <Loader2 size={16} /> : <Camera size={18} />}
                    <span style={{ fontSize: 9 }}>Foto</span>
                    <input type="file" accept="image/*" multiple capture="environment" onChange={(e) => { handleFotoVano(v.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", letterSpacing: "0.04em", color: C.brass, margin: 0 }}>Fori rilevati</h2>
            <button onClick={() => setEditing(templateVano(vani[vani.length - 1]))} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, color: C.bg, border: "none", borderRadius: 6, padding: "8px 12px", fontFamily: "Oswald", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
              <Plus size={15} /> Nuovo foro
            </button>
          </div>

          {vani.length === 0 && !form && (
            <div style={{ color: C.textDim, fontSize: 13, padding: 20, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
              Nessun foro ancora. Aggiungi il primo rilievo dal sopralluogo.
            </div>
          )}

          <div style={{ display: "grid", gap: 10 }}>
            {vani.map((v) => (
              <div key={v.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
                  <VanoDiagram larghezza={v.larghezza} altezza={v.altezza} numAnte={v.numAnte} tipo={v.tipo} apertoLato={v.apertoLato} />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontFamily: "Oswald", fontSize: 15, fontWeight: 600 }}>{v.numero || "—"} · {v.ambiente || "Ambiente non specificato"}</div>
                    <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono", marginTop: 2 }}>
                      {tipoVisualizzato(v)} · {v.materiale} · {v.colore || "colore n/d"} · {v.apertoLato} {v.numAnte ? `· ${v.numAnte} ante` : ""}
                    </div>
                    {v.vetro && <div style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>Vetro: {v.vetro}</div>}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                      {v.cassonetto?.presente && <Chip>Cassonetto</Chip>}
                      {v.cellini?.presente && <Chip>Cellini</Chip>}
                      {v.tapparelle?.presente && <Chip>Tapparella</Chip>}
                      {v.zanzariere?.presente && <Chip>Zanzariera</Chip>}
                      {v.scuri?.presente && <Chip>Scuri</Chip>}
                      {v.smontaggioVecchio === "Sì" && <Chip>Smontaggio</Chip>}
                      {v.foto?.length > 0 && <Chip>{v.foto.length} foto</Chip>}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => setEditing(v)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>Modifica</button>
                    <button onClick={() => setEditing({ ...v, id: crypto.randomUUID(), numero: incrementaNumero(v.numero), foto: [], fotoCantiere: [] })} title="Duplica foro" style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
                      <Copy size={13} /> Duplica
                    </button>
                    <button onClick={() => removeVano(v.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={14} /></button>
                  </div>
                </div>
                <input
                  value={v.note || ""}
                  onChange={(e) => aggiornaNotaVano(v.id, e.target.value)}
                  placeholder="Nota veloce su questo foro..."
                  style={{ ...inputStyle, fontSize: 12, padding: "6px 10px" }}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {modoSopralluogo !== "cartaceo" && form && <VanoForm vano={form} onSave={saveVano} onCancel={() => setEditing(null)} regoleDetrazioni={regoleDetrazioni} />}

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, margin: "0 0 10px" }}>Note generali sul sopralluogo</h3>
        <textarea
          value={noteSopralluogo || ""}
          onChange={(e) => setNoteSopralluogo(e.target.value)}
          placeholder="Appunti generali non legati a un singolo foro: accessi al cantiere, condizioni particolari, accordi presi a voce..."
          rows={3}
          style={{ ...inputStyle, width: "100%", resize: "vertical", fontFamily: "Inter" }}
        />

        {modoSopralluogo !== "cartaceo" && (
          <>
            <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, margin: "16px 0 8px" }}>Allegati</h3>
            <div style={{ fontSize: 11, color: C.textDim, marginBottom: 10 }}>Foto di disegni fatti a mano, schizzi, documenti aggiuntivi.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(allegati || []).map((a) => (
                <div key={a.id} style={{ position: "relative", width: 70, textAlign: "center" }}>
                  {a.immagine ? (
                    <img src={a.dati} alt={a.nome} style={{ width: 70, height: 70, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                  ) : (
                    <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(a); }} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 70, height: 70, borderRadius: 6, border: `1px solid ${C.border}`, color: C.textDim, textDecoration: "none", cursor: "pointer" }}>
                      <ImagePlus size={20} />
                    </a>
                  )}
                  <div style={{ fontSize: 9, color: C.textDim, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.nome}</div>
                  <button onClick={() => removeAllegato(a.id)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 16, height: 16, color: "white", cursor: "pointer", fontSize: 10, lineHeight: "16px" }}>×</button>
                </div>
              ))}
              <label style={{
                width: 70, height: 70, border: `1px dashed ${C.border}`, borderRadius: 6, display: "flex",
                flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.textDim, gap: 4,
              }}>
                {uploadingAllegato ? <Loader2 size={16} /> : <Plus size={16} />}
                <span style={{ fontSize: 9 }}>Aggiungi</span>
                <input type="file" accept="image/*,.pdf,.doc,.docx" multiple onChange={(e) => { handleAllegati(e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
              </label>
            </div>
          </>
        )}
      </section>

      <section style={{ background: C.surface, border: `1px solid ${stato === "Confermato" ? C.green : C.border}`, borderRadius: 10, padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: stato === "Confermato" ? C.green : C.textDim }}>
            {stato === "Confermato" ? "Sopralluogo confermato" : "Sopralluogo in bozza"}
          </div>
          <div style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>
            {stato === "Confermato" ? "Ordine fornitore, stato ordini e cantiere sono sbloccati." : "Salva e conferma dall'area personale per sbloccare gli step successivi."}
          </div>
          {stato === "Confermato" && (
            <button onClick={onRiportaInBozza} style={{ background: "none", border: "none", color: C.textDim, fontSize: 11, textDecoration: "underline", cursor: "pointer", padding: 0, marginTop: 6 }}>
              Riporta in bozza
            </button>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => apriPdfDaStampa()} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
            <Printer size={14} /> Stampa riepilogo
          </button>
          <button onClick={onSalvaSopralluogo} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 12 }}>
            Salva sopralluogo
          </button>
          <button onClick={onCreaPreventivo} style={{ background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 12 }}>
            Crea preventivo istantaneo
          </button>
        </div>
      </section>
    </div>
  );
}

function AccessorioBlock({ title, data, onChange, fields }) {
  const [open, setOpen] = useState(data.presente);
  function toggle() {
    const next = !data.presente;
    onChange({ ...data, presente: next });
    setOpen(next);
  }
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
      <button onClick={toggle} type="button" style={{
        width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "10px 12px",
        background: data.presente ? C.surface2 : "transparent", border: "none", cursor: "pointer",
        color: data.presente ? C.brass : C.textDim, fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em",
      }}>
        {data.presente ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {data.presente ? <CheckCircle2 size={14} /> : <Circle size={14} />}
        {title}
      </button>
      {data.presente && (
        <div style={{ padding: 12, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {fields.map(([key, label, type]) => (
            <Field key={key} label={label} full={key === "note"}>
              {type === "select-scorrimento" ? (
                <select style={inputStyle} value={data[key]} onChange={(e) => onChange({ ...data, [key]: e.target.value })}>
                  {SCORRIMENTI.map((s) => <option key={s}>{s}</option>)}
                </select>
              ) : key === "note" ? (
                <input type="text" style={inputStyle} value={data[key]} onChange={(e) => onChange({ ...data, [key]: e.target.value })} placeholder="Appunti su questo accessorio..." />
              ) : (
                <input type={type || "text"} style={inputStyle} value={data[key]} onChange={(e) => onChange({ ...data, [key]: e.target.value })} />
              )}
            </Field>
          ))}
        </div>
      )}
    </div>
  );
}

function VanoForm({ vano, onSave, onCancel, regoleDetrazioni }) {
  const [v, setV] = useState(vano);
  const upd = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const [uploading, setUploading] = useState(false);

  function applicaDetrazioniOra() {
    setV((prev) => applicaDetrazioni(prev, regoleDetrazioni));
  }

  // quando si attiva zanzariere/scuri, se il foro è già misurato calcola subito le misure
  function toggleAccessorioConDetrazione(chiave, categoria) {
    return (d) => {
      let nuovoDato = d;
      const eraAttivo = v[chiave]?.presente;
      if (d.presente && !eraAttivo && v.foroLarghezza && v.foroAltezza) {
        const r = regoleDetrazioni?.[categoria] || { l: 0, h: 0 };
        const fl = parseFloat(v.foroLarghezza) || 0;
        const fh = parseFloat(v.foroAltezza) || 0;
        nuovoDato = {
          ...d,
          larghezza: String(Math.max(0, fl - (parseFloat(r.l) || 0))),
          altezza: String(Math.max(0, fh - (parseFloat(r.h) || 0))),
        };
      }
      setV((prev) => ({ ...prev, [chiave]: nuovoDato }));
    };
  }

  async function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const nuove = await Promise.all(files.map((f) => compressImage(f)));
      setV((prev) => ({ ...prev, foto: [...prev.foto, ...nuove] }));
    } catch (err) {
      console.error("Errore caricamento foto", err);
    }
    setUploading(false);
    e.target.value = "";
  }
  function removeFoto(idx) {
    setV((prev) => ({ ...prev, foto: prev.foto.filter((_, i) => i !== idx) }));
  }

  return (
    <div style={{ background: C.surface2, border: `1px solid ${C.brassDim}`, borderRadius: 10, padding: 16, position: "relative" }}>
      <button onClick={onCancel} style={{ position: "absolute", top: 12, right: 12, background: "none", border: "none", color: C.textDim, cursor: "pointer" }}><X size={18} /></button>
      <h3 style={{ fontFamily: "Oswald", fontSize: 14, color: C.brass, textTransform: "uppercase", margin: "0 0 14px" }}>Scheda foro</h3>

      <div style={{ display: "flex", justifyContent: "center", padding: "6px 0 14px", borderBottom: `1px solid ${C.border}`, marginBottom: 14 }}>
        <VanoDiagram larghezza={v.larghezza} altezza={v.altezza} numAnte={v.numAnte} tipo={v.tipo} apertoLato={v.apertoLato} />
      </div>

      <div style={{ background: C.surface, border: `1px solid ${C.brassDim}`, borderRadius: 8, padding: 12, marginBottom: 14 }}>
        <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", color: C.brass, marginBottom: 8 }}>Misura del foro (vano murario)</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 10, alignItems: "end" }}>
          <Field label="Larghezza foro (mm)"><input type="number" style={inputStyle} value={v.foroLarghezza} onChange={upd("foroLarghezza")} placeholder="1250" /></Field>
          <Field label="Altezza foro (mm)"><input type="number" style={inputStyle} value={v.foroAltezza} onChange={upd("foroAltezza")} placeholder="1460" /></Field>
          <button type="button" onClick={applicaDetrazioniOra} disabled={!v.foroLarghezza || !v.foroAltezza} style={{
            background: v.foroLarghezza && v.foroAltezza ? C.brass : C.surface2, border: "none",
            color: v.foroLarghezza && v.foroAltezza ? C.bg : C.textDim, borderRadius: 6, padding: "9px 12px",
            cursor: v.foroLarghezza && v.foroAltezza ? "pointer" : "not-allowed", fontSize: 12, fontFamily: "Oswald", fontWeight: 600, whiteSpace: "nowrap",
          }}>
            Applica detrazioni
          </button>
        </div>
        <div style={{ fontSize: 11, color: C.textDim, marginTop: 6 }}>Calcola automaticamente le misure di serramento e accessori sottraendo le detrazioni standard (impostazioni ⚙️). Resta tutto modificabile a mano sotto.</div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
        <Field label="N. foro"><input style={inputStyle} value={v.numero} onChange={upd("numero")} placeholder="F1" /></Field>
        <Field label="Ambiente"><input style={inputStyle} value={v.ambiente} onChange={upd("ambiente")} placeholder="Cucina" /></Field>
        <Field label="Tipo serramento">
          <select style={inputStyle} value={v.tipo} onChange={upd("tipo")}>{TIPI.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        {v.tipo === "Altro" && (
          <Field label="Specifica tipo" full>
            <input style={inputStyle} value={v.tipoAltro} onChange={upd("tipoAltro")} placeholder="Es. Bilico, Sporgente, Battiscopa vetrato..." />
          </Field>
        )}
        <Field label="Larghezza (mm)"><input type="number" style={inputStyle} value={v.larghezza} onChange={upd("larghezza")} placeholder="1200" /></Field>
        <Field label="Altezza (mm)"><input type="number" style={inputStyle} value={v.altezza} onChange={upd("altezza")} placeholder="1450" /></Field>
        <Field label="Materiale">
          <select style={inputStyle} value={v.materiale} onChange={upd("materiale")}>{MATERIALI.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Colore"><input style={inputStyle} value={v.colore} onChange={upd("colore")} placeholder="RAL 7016" /></Field>
        <Field label="Lato apertura">
          <select style={inputStyle} value={v.apertoLato} onChange={upd("apertoLato")}>{LATI.map((l) => <option key={l}>{l}</option>)}</select>
        </Field>
        <Field label="N. ante"><input type="number" style={inputStyle} value={v.numAnte} onChange={upd("numAnte")} placeholder="2" /></Field>
        <Field label="Smontaggio del vecchio">
          <select style={inputStyle} value={v.smontaggioVecchio} onChange={upd("smontaggioVecchio")}>{SMONTAGGIO.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
        <Field label="Vetro"><input style={inputStyle} value={v.vetro} onChange={upd("vetro")} placeholder="4/16/4 bassoemissivo" /></Field>
        <Field label="Tipo telaio"><input style={inputStyle} value={v.tipoTelaio} onChange={upd("tipoTelaio")} placeholder="Monoblocco / a taglio termico" /></Field>
        <Field label="Ferramenta"><input style={inputStyle} value={v.ferramenta} onChange={upd("ferramenta")} placeholder="Maico Multi-Matic" /></Field>
        <Field label="Colore ferramenta"><input style={inputStyle} value={v.coloreFerramenta} onChange={upd("coloreFerramenta")} placeholder="Argento" /></Field>
        <Field label="Tipo maniglia"><input style={inputStyle} value={v.tipoManiglia} onChange={upd("tipoManiglia")} placeholder="Cremonese / a leva" /></Field>
        <Field label="Altezza maniglia (mm)"><input type="text" style={inputStyle} value={v.altezzaManiglia} onChange={upd("altezzaManiglia")} placeholder="1000" /></Field>
        <Field label="Coprifili interni"><input style={inputStyle} value={v.coprifiliInterni} onChange={upd("coprifiliInterni")} placeholder="30mm" /></Field>
        <Field label="Coprifili esterni"><input style={inputStyle} value={v.coprifiliEsterni} onChange={upd("coprifiliEsterni")} placeholder="30mm" /></Field>
      </div>

      <div style={{ marginTop: 16, display: "grid", gap: 8 }}>
        <div style={{ fontSize: 11, color: C.textDim, textTransform: "uppercase", letterSpacing: "0.04em", fontFamily: "Oswald" }}>Accessori</div>
        <AccessorioBlock title="Cassonetto" data={v.cassonetto} onChange={(d) => setV({ ...v, cassonetto: d })}
          fields={[["larghezza", "Larghezza (mm)", "number"], ["altezza", "Altezza (mm)", "number"], ["profondita", "Profondità (mm)", "number"], ["materiale", "Materiale"], ["colore", "Colore"], ["note", "Note"]]} />
        <AccessorioBlock title="Cellini" data={v.cellini} onChange={(d) => setV({ ...v, cellini: d })}
          fields={[["larghezza", "Larghezza (mm)", "number"], ["altezza", "Altezza (mm)", "number"], ["colore", "Colore"], ["modello", "Modello"], ["note", "Note"]]} />
        <AccessorioBlock title="Tapparelle" data={v.tapparelle} onChange={(d) => setV({ ...v, tapparelle: d })}
          fields={[["larghezza", "Larghezza (mm)", "number"], ["altezza", "Altezza (mm)", "number"], ["colore", "Colore"], ["note", "Note (motore, kit rullo, corda...)"]]} />
        <AccessorioBlock title="Zanzariere" data={v.zanzariere} onChange={toggleAccessorioConDetrazione("zanzariere", "Zanzariere")}
          fields={[["larghezza", "Larghezza (mm)", "number"], ["altezza", "Altezza (mm)", "number"], ["colore", "Colore"], ["modello", "Modello"], ["scorrimento", "Scorrimento", "select-scorrimento"], ["note", "Note"]]} />
        <AccessorioBlock title="Scuri" data={v.scuri} onChange={toggleAccessorioConDetrazione("scuri", "Scuri")}
          fields={[["larghezza", "Larghezza (mm)", "number"], ["altezza", "Altezza (mm)", "number"], ["modello", "Modello"], ["colore", "Colore"], ["note", "Note"]]} />
      </div>

      <div style={{ marginTop: 16 }}>
        <div style={{ fontSize: 11, color: C.textDim, textTransform: "uppercase", letterSpacing: "0.04em", fontFamily: "Oswald", marginBottom: 8 }}>Foto</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {v.foto.map((f, i) => (
            <div key={i} style={{ position: "relative", width: 72, height: 72 }}>
              <img src={f} alt={`foto ${i + 1}`} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
              <button onClick={() => removeFoto(i)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 18, height: 18, color: "white", cursor: "pointer", fontSize: 11, lineHeight: "18px" }}>×</button>
            </div>
          ))}
          <label style={{
            width: 72, height: 72, border: `1px dashed ${C.border}`, borderRadius: 6, display: "flex",
            flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.textDim, gap: 4,
          }}>
            {uploading ? <Loader2 size={16} /> : <ImagePlus size={16} />}
            <span style={{ fontSize: 9 }}>{uploading ? "..." : "Carica"}</span>
            <input type="file" accept="image/*" multiple onChange={handleFiles} style={{ display: "none" }} />
          </label>
        </div>
        <div style={{ fontSize: 10, color: C.textDim, marginTop: 6 }}>Le foto vengono compresse automaticamente per il salvataggio.</div>
      </div>

      <div style={{ marginTop: 14 }}>
        <Field label="Note sopralluogo">
          <textarea style={{ ...inputStyle, minHeight: 60, resize: "vertical" }} value={v.note} onChange={upd("note")} placeholder="Muro fuori piombo, presenza cassonetto, ecc." />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 14, justifyContent: "flex-end" }}>
        <button onClick={onCancel} style={{ background: "transparent", border: `1px solid ${C.border}`, color: C.textDim, borderRadius: 6, padding: "8px 14px", cursor: "pointer" }}>Annulla</button>
        <button onClick={() => onSave(v)} style={{ background: C.brass, border: "none", color: C.bg, fontWeight: 600, borderRadius: 6, padding: "8px 16px", cursor: "pointer", fontFamily: "Oswald" }}>Salva foro</button>
      </div>
    </div>
  );
}

// ---------- Preventivo ----------
function PreventivoTab({ cliente, mqPerCategoria, prezziMq, setPrezziMq, margine, setMargine, sconto, setSconto, vociExtra, setVociExtra, calcolo, codiceCliente, preventivoCliente, onCondividi, onVerifica, condivisioneStato, onStampaCliente, onSalvaSopralluogo, preventivoUfficiale, setPreventivoUfficiale, modificheNonCondivise, modoSopralluogo }) {
  function updPrezzo(categoria, val) {
    setPrezziMq({ [categoria]: val });
  }
  const haDati = mqPerCategoria.some((c) => c.count > 0);

  function eliminaPreventivoIstantaneo() {
    if (!window.confirm("Eliminare il preventivo istantaneo? Prezzi, sconto e voci extra verranno azzerati. L'azione non è reversibile.")) return;
    const reset = {};
    mqPerCategoria.forEach((c) => { reset[c.categoria] = ""; });
    setPrezziMq(reset);
    setSconto(0);
    setVociExtra([]);
  }

  function addVoce() {
    setVociExtra((prev) => [...prev, { id: crypto.randomUUID(), descrizione: "", quantita: 1, prezzoUnitario: "" }]);
  }
  function updVoce(id, patch) {
    setVociExtra((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }
  function removeVoce(id) {
    setVociExtra((prev) => prev.filter((e) => e.id !== id));
  }

  const [caricando, setCaricando] = useState(false);
  async function handleCaricaPreventivo(file) {
    if (!file) return;
    setCaricando(true);
    try {
      const allegato = await leggiAllegato(file);
      setPreventivoUfficiale({ ...allegato, caricatoIl: new Date().toISOString().slice(0, 10) });
    } finally {
      setCaricando(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h1 style={{ fontFamily: "Oswald", fontSize: 18, fontWeight: 600, margin: 0 }}>Preventivi — {cliente.nome || "cliente da definire"}</h1>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", color: C.brass, margin: 0 }}>Preventivo istantaneo</h2>
        <button onClick={() => apriPdfDaStampa()} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
          <Printer size={14} /> Stampa / PDF
        </button>
      </div>

      {modoSopralluogo !== "cartaceo" && (
        !haDati ? (
          <div style={{ color: C.textDim, fontSize: 13, padding: 20, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>
            Aggiungi prima i fori nella tab Sopralluogo.
          </div>
        ) : (
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: C.surface2, textAlign: "left" }}>
                  <th style={th}>Categoria</th><th style={th}>N. elementi</th><th style={th}>Quantità</th><th style={th}>Prezzo unitario (€)</th><th style={th}>Subtotale (€)</th>
                </tr>
              </thead>
              <tbody>
                {mqPerCategoria.filter((c) => c.count > 0).map((c) => {
                  const prezzo = parseFloat(prezziMq?.[c.categoria]) || 0;
                  const subtotale = c.valore * prezzo;
                  return (
                    <tr key={c.categoria} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={td}>{c.label}</td>
                      <td style={{ ...td, color: C.textDim }}>{c.count}</td>
                      <td style={{ ...td, fontFamily: "IBM Plex Mono", color: C.textDim }}>{c.valore.toFixed(2)} {c.unit}</td>
                      <td style={td}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <input type="number" value={prezziMq?.[c.categoria] || ""} onChange={(e) => updPrezzo(c.categoria, e.target.value)}
                            style={{ ...inputStyle, width: 90, padding: "5px 8px" }} placeholder="0" />
                          <span style={{ fontSize: 11, color: C.textDim }}>/{c.unit}</span>
                        </div>
                      </td>
                      <td style={{ ...td, fontFamily: "IBM Plex Mono" }}>€ {subtotale.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {modoSopralluogo === "cartaceo" && (
        <div style={{ fontSize: 12, color: C.textDim }}>
          Sopralluogo cartaceo: nessuna categoria precompilata. Aggiungi le voci del preventivo manualmente qui sotto.
        </div>
      )}

      <section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.textDim, margin: 0 }}>Voci extra (posa, smaltimento, trasporto...)</h3>
          <button onClick={addVoce} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 12 }}>
            <Plus size={13} /> Aggiungi voce
          </button>
        </div>
        {(!vociExtra || vociExtra.length === 0) ? (
          <div style={{ color: C.textDim, fontSize: 12, padding: 14, border: `1px dashed ${C.border}`, borderRadius: 8 }}>Nessuna voce extra aggiunta.</div>
        ) : (
          <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: C.surface2, textAlign: "left" }}>
                  <th style={th}>Descrizione</th><th style={th}>Quantità</th><th style={th}>Prezzo unitario (€)</th><th style={th}>Totale (€)</th><th style={th}></th>
                </tr>
              </thead>
              <tbody>
                {vociExtra.map((e) => {
                  const qta = parseFloat(e.quantita) || 0;
                  const prezzoU = parseFloat(e.prezzoUnitario) || 0;
                  const totaleVoce = qta * prezzoU;
                  return (
                    <tr key={e.id} style={{ borderTop: `1px solid ${C.border}` }}>
                      <td style={td}>
                        <input style={{ ...inputStyle, minWidth: 160 }} value={e.descrizione} onChange={(ev) => updVoce(e.id, { descrizione: ev.target.value })} placeholder="Posa in opera / Smaltimento / Trasporto..." />
                      </td>
                      <td style={td}>
                        <input type="number" style={{ ...inputStyle, width: 70, padding: "5px 8px" }} value={e.quantita} onChange={(ev) => updVoce(e.id, { quantita: ev.target.value })} placeholder="1" />
                      </td>
                      <td style={td}>
                        <input type="number" style={{ ...inputStyle, width: 90, padding: "5px 8px" }} value={e.prezzoUnitario} onChange={(ev) => updVoce(e.id, { prezzoUnitario: ev.target.value })} placeholder="0" />
                      </td>
                      <td style={{ ...td, fontFamily: "IBM Plex Mono" }}>€ {totaleVoce.toFixed(2)}</td>
                      <td style={td}>
                        <button onClick={() => removeVoce(e.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "6px 8px", cursor: "pointer" }}><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 14 }}>
          <Field label="Margine / rincaro (%)">
            <input type="number" style={{ ...inputStyle, width: 100 }} value={margine} onChange={(e) => setMargine(e.target.value)} />
          </Field>
          <Field label="Sconto cliente (%)">
            <input type="number" style={{ ...inputStyle, width: 100 }} value={sconto} onChange={(e) => setSconto(e.target.value)} placeholder="0" />
          </Field>
        </div>
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.textDim }}>
            <span>Totale costi</span><span style={{ fontFamily: "IBM Plex Mono" }}>€ {calcolo.totaleCosti.toFixed(2)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: calcolo.scontoImporto > 0 ? C.red : C.textDim }}>
            <span>Totale margine{calcolo.scontoImporto > 0 ? " (dopo lo sconto)" : ""}</span>
            <span style={{ fontFamily: "IBM Plex Mono", fontWeight: calcolo.scontoImporto > 0 ? 700 : 400 }}>€ {calcolo.margineNetto.toFixed(2)}</span>
          </div>
          {calcolo.scontoImporto > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.textDim }}>
              <span>di cui sconto ({sconto}%)</span><span style={{ fontFamily: "IBM Plex Mono" }}>− € {calcolo.scontoImporto.toFixed(2)}</span>
            </div>
          )}
          {calcolo.margineNetto < 0 && (
            <div style={{ fontSize: 11, color: C.red, fontWeight: 600 }}>⚠ Stai vendendo sotto costo</div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 10, marginTop: 4, borderTop: `1px solid ${C.border}` }}>
            <span style={{ fontSize: 12, color: C.textDim, textTransform: "uppercase", letterSpacing: "0.05em" }}>Totale preventivo</span>
            <span style={{ fontFamily: "Oswald", fontSize: 26, fontWeight: 600, color: C.brass }}>€ {calcolo.totale.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={eliminaPreventivoIstantaneo} style={{ display: "flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 12 }}>
          <Trash2 size={13} /> Elimina preventivo istantaneo
        </button>
      </div>

      <section style={{ background: C.surface, border: `1px solid ${C.brassDim}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <div>
            <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: 0 }}>Preventivo cliente</h3>
            <div style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>Versione da stampare o firmare: mostra solo le voci con i prezzi di vendita, niente costi o margini interni.</div>
          </div>
          <button onClick={onStampaCliente} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }}>
            <Printer size={14} /> Genera PDF cliente
          </button>
        </div>
      </section>

      <section style={{ background: C.surface, border: `1px solid ${modificheNonCondivise ? C.brass : C.brassDim}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
          <div>
            <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", color: C.brass, margin: 0 }}>Portale cliente</h3>
            <div style={{ fontSize: 12, color: C.textDim, marginTop: 2 }}>Il cliente vede il preventivo, firma per accettare, e segue lo stato dell'ordine da qui in poi. Si aggiorna da solo dopo ogni modifica.</div>
          </div>
          {preventivoCliente?.statoCliente === "Accettato" ? (
            <span style={{ display: "flex", alignItems: "center", gap: 6, color: C.green, fontFamily: "Oswald", fontSize: 12 }}>
              <CheckCircle2 size={14} /> Accettato{preventivoCliente.dataFirma ? ` il ${preventivoCliente.dataFirma}` : ""}
            </span>
          ) : (
            <Chip>{preventivoCliente?.statoCliente || "Non inviato"}</Chip>
          )}
        </div>

        {modificheNonCondivise && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.brass, fontSize: 12, marginBottom: 10, background: "rgba(180,140,60,0.1)", padding: "8px 10px", borderRadius: 6 }}>
            ⏳ Sincronizzazione col cliente in corso... si aggiorna da sola tra pochi secondi.
          </div>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button onClick={onCondividi} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }}>
            <Send size={13} /> {codiceCliente ? "Forza aggiornamento adesso" : "Genera link cliente"}
          </button>
          {codiceCliente && (
            <button onClick={onVerifica} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 14px", cursor: "pointer", fontSize: 12 }}>
              Verifica accettazione
            </button>
          )}
          {condivisioneStato && <span style={{ fontSize: 12, color: C.textDim }}>{condivisioneStato}</span>}
        </div>

        {codiceCliente && (
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Link2 size={14} color={C.textDim} />
            <code style={{ fontSize: 12, fontFamily: "IBM Plex Mono", color: C.text, background: C.surface2, padding: "6px 10px", borderRadius: 6, wordBreak: "break-all" }}>
              {typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}#cliente=${codiceCliente}` : `#cliente=${codiceCliente}`}
            </code>
            <button onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}#cliente=${codiceCliente}`)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 11 }}>
              Copia
            </button>
          </div>
        )}
      </section>

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", color: C.brass, margin: "0 0 4px" }}>Preventivo ufficiale</h2>
        <p style={{ fontSize: 12, color: C.textDim, marginTop: 0, marginBottom: 12 }}>
          Carica qui il documento del preventivo definitivo (PDF o immagine) preparato per il cliente, se lo hai fatto fuori da quest'app.
        </p>
        {preventivoUfficiale ? (
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {preventivoUfficiale.immagine ? (
              <img src={preventivoUfficiale.dati} alt={preventivoUfficiale.nome} style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
            ) : (
              <div style={{ width: 60, height: 60, borderRadius: 6, border: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "center", color: C.textDim }}>
                <ImagePlus size={22} />
              </div>
            )}
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 13 }}>{preventivoUfficiale.nome}</div>
              <div style={{ fontSize: 11, color: C.textDim }}>Caricato il {preventivoUfficiale.caricatoIl}</div>
            </div>
            <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(preventivoUfficiale); }} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, textDecoration: "none" }}>
              Apri / Scarica
            </a>
            <label style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
              Sostituisci
              <input type="file" accept="image/*,.pdf" onChange={(e) => { handleCaricaPreventivo(e.target.files[0]); e.target.value = ""; }} style={{ display: "none" }} />
            </label>
            <button onClick={() => setPreventivoUfficiale(null)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "8px", cursor: "pointer" }}><Trash2 size={14} /></button>
          </div>
        ) : (
          <label style={{
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8, border: `1px dashed ${C.border}`, borderRadius: 8,
            padding: 20, cursor: "pointer", color: C.textDim, fontSize: 13,
          }}>
            {caricando ? <Loader2 size={16} /> : <Plus size={16} />}
            Carica preventivo (PDF o immagine)
            <input type="file" accept="image/*,.pdf" onChange={(e) => { handleCaricaPreventivo(e.target.files[0]); e.target.value = ""; }} style={{ display: "none" }} />
          </label>
        )}
      </section>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={onSalvaSopralluogo} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "10px 20px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 13 }}>
          Salva sopralluogo
        </button>
      </div>
    </div>
  );
}
const th = { padding: "10px 12px", fontFamily: "Oswald", fontSize: 11, textTransform: "uppercase", color: C.textDim, letterSpacing: "0.04em" };
const td = { padding: "10px 12px" };

// ---------- Costruzione sezioni per categoria (condiviso tra tab e stampa) ----------
function buildOrdineSections(vani, modoSopralluogo) {
  return [
    {
      key: "serramenti", categoria: "Serramento", title: "Serramenti",
      items: modoSopralluogo === "cartaceo" ? [] : vani,
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Tipo", (v) => tipoVisualizzato(v)],
        ["Misure", (v) => `${v.larghezza}×${v.altezza} mm`],
        ["Materiale", (v) => v.materiale],
        ["Colore", (v) => v.colore],
        ["Lato apertura", (v) => `${v.apertoLato}${v.numAnte ? " · " + v.numAnte + " ante" : ""}`],
        ["Smontaggio vecchio", (v) => v.smontaggioVecchio],
        ["Vetro", (v) => v.vetro],
        ["Tipo telaio", (v) => v.tipoTelaio],
        ["Ferramenta", (v) => v.ferramenta],
        ["Col. ferramenta", (v) => v.coloreFerramenta],
        ["Tipo maniglia", (v) => v.tipoManiglia],
        ["Alt. maniglia", (v) => (v.altezzaManiglia ? v.altezzaManiglia + " mm" : "")],
        ["Coprifili int/est", (v) => `${v.coprifiliInterni || "—"} / ${v.coprifiliEsterni || "—"}`],
      ],
    },
    {
      key: "cassonetti", categoria: "Cassonetto", title: "Cassonetti",
      items: vani.filter((v) => v.cassonetto?.presente),
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Misure L×A×P", (v) => `${v.cassonetto.larghezza}×${v.cassonetto.altezza}×${v.cassonetto.profondita} mm`],
        ["Materiale", (v) => v.cassonetto.materiale],
        ["Colore", (v) => v.cassonetto.colore],
      ],
    },
    {
      key: "cellini", categoria: "Cellini", title: "Cellini",
      items: vani.filter((v) => v.cellini?.presente),
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Misure", (v) => `${v.cellini.larghezza}×${v.cellini.altezza} mm`],
        ["Modello", (v) => v.cellini.modello],
        ["Colore", (v) => v.cellini.colore],
      ],
    },
    {
      key: "tapparelle", categoria: "Tapparelle", title: "Tapparelle",
      items: vani.filter((v) => v.tapparelle?.presente),
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Misure", (v) => `${v.tapparelle.larghezza}×${v.tapparelle.altezza} mm`],
        ["Colore", (v) => v.tapparelle.colore],
        ["Note", (v) => v.tapparelle.note],
      ],
    },
    {
      key: "zanzariere", categoria: "Zanzariere", title: "Zanzariere",
      items: vani.filter((v) => v.zanzariere?.presente),
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Misure", (v) => `${v.zanzariere.larghezza}×${v.zanzariere.altezza} mm`],
        ["Colore", (v) => v.zanzariere.colore],
        ["Modello", (v) => v.zanzariere.modello],
        ["Scorrimento", (v) => v.zanzariere.scorrimento],
      ],
    },
    {
      key: "scuri", categoria: "Scuri", title: "Scuri",
      items: vani.filter((v) => v.scuri?.presente),
      columns: [
        ["Foro", (v) => `${v.numero} · ${v.ambiente}`],
        ["Misure", (v) => `${v.scuri.larghezza}×${v.scuri.altezza} mm`],
        ["Modello", (v) => v.scuri.modello],
        ["Colore", (v) => v.scuri.colore],
      ],
    },
  ];
}

// ---------- Ordine fornitore (aree per categoria) ----------
function buildMailtoOrdine(sec, cliente, ord, vociCategoria) {
  const subject = encodeURIComponent(`Ordine ${sec.title} — ${cliente?.nome || "cliente"}`);
  const righe = sec.items.map((v) => sec.columns.map(([label, fn]) => `${label}: ${fn(v) || "—"}`).join(" · "));
  const righeExtra = (vociCategoria || []).map((v) => `+ ${v.descrizione} — Quantità: ${v.quantita || "—"}${v.note ? ` — ${v.note}` : ""}`);
  const corpo = [
    `Buongiorno${ord?.fornitore ? " " + ord.fornitore : ""},`,
    ``,
    `in allegato/di seguito l'ordine per la categoria "${sec.title}" relativo al cliente ${cliente?.nome || ""} (${cliente?.indirizzo || ""}).`,
    ``,
    ...righe,
    ...righeExtra,
    ``,
    `Restiamo in attesa di conferma.`,
    `Grazie.`,
  ].join("\n");
  return `mailto:?subject=${subject}&body=${encodeURIComponent(corpo)}`;
}

function OrdineTab({ vani, cliente, ordiniCategoria, setOrdiniCategoria, onStampaCategoria, vociOrdineExtra, setVociOrdineExtra, onSalva, modoSopralluogo }) {
  const sections = buildOrdineSections(vani, modoSopralluogo);
  const [caricandoFile, setCaricandoFile] = useState(null); // categoria in caricamento
  function addVoceExtra(categoria) {
    setVociOrdineExtra((prev) => [...(prev || []), { id: crypto.randomUUID(), categoria, descrizione: "", quantita: "", note: "" }]);
  }
  function updVoceExtra(id, patch) {
    setVociOrdineExtra((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  }
  function removeVoceExtra(id) {
    setVociOrdineExtra((prev) => prev.filter((v) => v.id !== id));
  }
  async function handleFileOrdine(categoria, file) {
    if (!file) return;
    setCaricandoFile(categoria);
    try {
      const allegato = await leggiAllegato(file);
      setOrdiniCategoria((prev) => ({
        ...prev,
        [categoria]: { ...(prev[categoria] || {}), fileOrdine: { ...allegato, caricatoIl: new Date().toISOString().slice(0, 10) } },
      }));
    } finally {
      setCaricandoFile(null);
    }
  }
  function rimuoviFileOrdine(categoria) {
    setOrdiniCategoria((prev) => ({ ...prev, [categoria]: { ...(prev[categoria] || {}), fileOrdine: null } }));
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", color: C.brass, margin: 0 }}>Ordine fornitore</h2>
        <button onClick={() => { onStampaCategoria(null); setTimeout(() => apriPdfDaStampa(), 0); }} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
          <Printer size={14} /> Stampa tutto
        </button>
      </div>
      {sections.map((sec) => {
        const vociCategoria = (vociOrdineExtra || []).filter((v) => v.categoria === sec.categoria);
        return (
          <section key={sec.key}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.textDim, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                {sec.title} {modoSopralluogo !== "cartaceo" && <span style={{ color: C.brass, fontFamily: "IBM Plex Mono", fontSize: 11 }}>({sec.items.length})</span>}
              </h3>
              {sec.items.length > 0 && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => onStampaCategoria(sec.categoria)} style={{ display: "flex", alignItems: "center", gap: 5, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "5px 9px", cursor: "pointer", fontSize: 11 }}>
                    <Printer size={12} /> Apri PDF
                  </button>
                </div>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
              {ordiniCategoria?.[sec.categoria]?.fileOrdine ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 6, padding: "6px 10px", fontSize: 11 }}>
                  <FileText size={13} color={C.brass} />
                  <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(ordiniCategoria[sec.categoria].fileOrdine); }} style={{ color: C.text, textDecoration: "underline", cursor: "pointer" }}>
                    {ordiniCategoria[sec.categoria].fileOrdine.nome}
                  </a>
                  <span style={{ color: C.textDim }}>caricato il {ordiniCategoria[sec.categoria].fileOrdine.caricatoIl}</span>
                  <button onClick={() => rimuoviFileOrdine(sec.categoria)} style={{ background: "transparent", border: "none", color: C.red, cursor: "pointer", display: "flex" }}><X size={13} /></button>
                </div>
              ) : (
                <label style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: `1px dashed ${C.border}`, color: C.textDim, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 11 }}>
                  {caricandoFile === sec.categoria ? <Loader2 size={12} /> : <ImagePlus size={12} />} Carica file ordine (foto/PDF)
                  <input type="file" accept="image/*,.pdf" style={{ display: "none" }} onChange={(e) => { handleFileOrdine(sec.categoria, e.target.files[0]); e.target.value = ""; }} />
                </label>
              )}
            </div>
            {modoSopralluogo !== "cartaceo" && (
              <>
                {sec.items.length === 0 ? (
                  <div style={{ color: C.textDim, fontSize: 12, padding: 14, border: `1px dashed ${C.border}`, borderRadius: 8 }}>Nessun elemento in questa categoria.</div>
                ) : (
                  <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: C.surface2, textAlign: "left" }}>
                          {sec.columns.map(([label]) => <th key={label} style={th}>{label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {sec.items.map((v) => (
                          <tr key={v.id} style={{ borderTop: `1px solid ${C.border}` }}>
                            {sec.columns.map(([label, fn]) => <td key={label} style={td}>{fn(v)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ marginTop: 8 }}>
                  {vociCategoria.length > 0 && (
                    <div style={{ display: "grid", gap: 6, marginBottom: 8 }}>
                      {vociCategoria.map((v) => (
                        <div key={v.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <input style={{ ...inputStyle, flex: 2, minWidth: 140, padding: "6px 10px" }} value={v.descrizione} onChange={(e) => updVoceExtra(v.id, { descrizione: e.target.value })} placeholder={`Es. Coprifili per ${sec.title.toLowerCase()}`} />
                          <input style={{ ...inputStyle, width: 90, padding: "6px 10px" }} value={v.quantita} onChange={(e) => updVoceExtra(v.id, { quantita: e.target.value })} placeholder="Quantità" />
                          <input style={{ ...inputStyle, flex: 1, minWidth: 120, padding: "6px 10px" }} value={v.note} onChange={(e) => updVoceExtra(v.id, { note: e.target.value })} placeholder="Note" />
                          <button onClick={() => removeVoceExtra(v.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "7px", cursor: "pointer" }}><Trash2 size={12} /></button>
                        </div>
                      ))}
                    </div>
                  )}
                  <button onClick={() => addVoceExtra(sec.categoria)} style={{ display: "flex", alignItems: "center", gap: 5, background: "none", border: `1px dashed ${C.border}`, color: C.textDim, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 11 }}>
                    <Plus size={12} /> Aggiungi voce a {sec.title.toLowerCase()}
                  </button>
                </div>
              </>
            )}
          </section>
        );
      })}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={onSalva} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "10px 20px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 13 }}>
          Salva
        </button>
      </div>
    </div>
  );
}

// ---------- Stato ordini / materiali ----------

function MaterialiTab({ vani, ordiniCategoria, setOrdiniCategoria, onSalva, modoSopralluogo }) {
  const gruppi = buildOrdineSections(vani, modoSopralluogo);
  function updOrdine(categoria, patch) {
    setOrdiniCategoria((prev) => ({ ...prev, [categoria]: { ...(prev[categoria] || {}), ...patch } }));
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", color: C.brass, margin: 0 }}>Stato ordini materiali</h2>
        <button onClick={() => apriPdfDaStampa()} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
          <Printer size={14} /> Stampa / PDF
        </button>
      </div>

      {gruppi.map((g) => {
        const ord = ordiniCategoria?.[g.categoria] || { fornitore: "", stato: "Da ordinare", dataArrivo: "" };
        const fileOrdine = ord.fileOrdine;
        return (
          <section key={g.categoria}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.textDim, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                {g.categoria} <span style={{ color: C.brass, fontFamily: "IBM Plex Mono", fontSize: 11 }}>({g.items.length})</span>
              </h3>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.textDim, cursor: "pointer" }}>
                <input type="checkbox" checked={!!ord.flagMateriale} onChange={(e) => updOrdine(g.categoria, { flagMateriale: e.target.checked })} />
                Materiale da ordinare in questa categoria
              </label>
            </div>
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, overflow: "hidden" }}>
              <div style={{ background: C.surface2, padding: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, borderBottom: `1px solid ${C.border}` }}>
                <Field label="Fornitore">
                  <input style={inputStyle} value={ord.fornitore} onChange={(e) => updOrdine(g.categoria, { fornitore: e.target.value })} placeholder="Nome fornitore" />
                </Field>
                <Field label="Arrivo previsto">
                  <input type="date" style={inputStyle} value={ord.dataArrivo} onChange={(e) => updOrdine(g.categoria, { dataArrivo: e.target.value })} />
                </Field>
                <div>
                  <Field label="Stato ordine">
                    <select style={inputStyle} value={ord.stato} onChange={(e) => updOrdine(g.categoria, { stato: e.target.value, aggiornatoIl: new Date().toISOString().slice(0, 10) })}>
                      {STATI_ORDINE.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Field>
                  {ord.aggiornatoIl && <div style={{ fontSize: 10, color: C.textDim, marginTop: 4 }}>Aggiornato il {ord.aggiornatoIl}</div>}
                </div>
              </div>

              {g.items.length > 0 ? (
                // sopralluogo digitale: resoconto dai dati dei fori
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: C.surface, textAlign: "left" }}>
                      {g.columns.map(([label]) => <th key={label} style={th}>{label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((v) => (
                      <tr key={v.id} style={{ borderTop: `1px solid ${C.border}` }}>
                        {g.columns.map(([label, fn]) => <td key={label} style={td}>{fn(v)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : fileOrdine ? (
                // sopralluogo cartaceo: mostriamo il file caricato in Ordine fornitore
                <div style={{ padding: 14, display: "flex", alignItems: "center", gap: 10 }}>
                  <FileText size={16} color={C.brass} />
                  <a href="#" onClick={(e) => { e.preventDefault(); apriAllegato(fileOrdine); }} style={{ color: C.text, fontSize: 13, textDecoration: "underline", cursor: "pointer" }}>{fileOrdine.nome}</a>
                  <span style={{ fontSize: 11, color: C.textDim }}>caricato il {fileOrdine.caricatoIl}</span>
                </div>
              ) : (
                <div style={{ color: C.textDim, fontSize: 12, padding: 14 }}>
                  Nessun elemento in questa categoria. Se il sopralluogo è cartaceo, carica il file ordine dal tab "Ordine fornitore".
                </div>
              )}
            </div>
          </section>
        );
      })}

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button onClick={onSalva} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "10px 20px", cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 13 }}>
          Salva
        </button>
      </div>
    </div>
  );
}

// ---------- Cantiere ----------
// stato materiali aggregato di un progetto (il "migliore" tra le categorie), usato in agenda e portale cliente
function statoMaterialiAggregato(ordiniCategoria) {
  const stati = Object.values(ordiniCategoria || {}).map((o) => o.stato).filter(Boolean);
  if (stati.length === 0) return "";
  if (stati.every((s) => s === "Consegnato")) return "Consegnato";
  if (stati.some((s) => s === "Ordinato" || s === "Consegnato")) return "Ordinato";
  return "Da ordinare";
}
// true se ALMENO UNA categoria con materiali reali (dati digitali, file caricato o flag manuale) è ancora ferma a "Da ordinare"
function haCategorieDaOrdinare(p) {
  const gruppi = buildOrdineSections(p.vani || [], p.modoSopralluogo).filter((g) => g.items.length > 0 || p.ordiniCategoria?.[g.categoria]?.fileOrdine || p.ordiniCategoria?.[g.categoria]?.flagMateriale);
  if (gruppi.length === 0) return false;
  return gruppi.some((g) => {
    const stato = p.ordiniCategoria?.[g.categoria]?.stato;
    return !stato || stato === "Da ordinare";
  });
}

// mostra il tipo serramento personalizzato quando è stato scelto "Altro"
function tipoVisualizzato(v) {
  return v.tipo === "Altro" ? (v.tipoAltro || "Altro") : v.tipo;
}

function categorieDiVano(v) {
  const cats = ["Serramento"];
  if (v.cassonetto?.presente) cats.push("Cassonetto");
  if (v.cellini?.presente) cats.push("Cellini");
  if (v.tapparelle?.presente) cats.push("Tapparelle");
  if (v.zanzariere?.presente) cats.push("Zanzariere");
  if (v.scuri?.presente) cats.push("Scuri");
  return cats;
}

function CantiereTab({ vani, setVani, cantiere, setCantiere, collaudo, setCollaudo, onSalva, onStampaCollaudo, onStampaRiepilogo, onLavoroCompletato, codicePosatori, onCondividiPosatori, onVerificaPosatori, sincronizzazionePosatoriStato, modoSopralluogo, allegati, noteSopralluogo }) {
  const [mostraRiepilogo, setMostraRiepilogo] = useState(false);
  const [caricandoFotoForo, setCaricandoFotoForo] = useState(null);
  function nuovoForoManuale() {
    setVani((prev) => [...prev, { ...emptyVano(), numero: `Foro ${prev.length + 1}` }]);
  }
  function rimuoviForoManuale(id) {
    if (!window.confirm("Eliminare questo foro e le sue foto?")) return;
    setVani((prev) => prev.filter((v) => v.id !== id));
  }
  async function handleFotoForoManuale(id, files) {
    setCaricandoFotoForo(id);
    try {
      const nuove = await Promise.all(Array.from(files).map((f) => compressImage(f)));
      setVani((prev) => prev.map((v) => (v.id === id ? { ...v, foto: [...(v.foto || []), ...nuove] } : v)));
    } finally {
      setCaricandoFotoForo(null);
    }
  }
  function rimuoviFotoForoManuale(id, idx) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, foto: v.foto.filter((_, i) => i !== idx) } : v)));
  }
  function aggiornaNoteForoManuale(id, note) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, note } : v)));
  }
  function aggiornaAmbienteForoManuale(id, ambiente) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, ambiente } : v)));
  }
  function handleAggiornaAgenda() {
    setCantiere({ agendaAggiornataIl: new Date().toISOString().slice(0, 10) });
  }
  function toggleMontato(id) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, montato: !v.montato } : v)));
  }
  function updNote(id, val) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, noteMontaggio: val } : v)));
  }
  async function handleFotoCantiere(id, files) {
    const nuove = await Promise.all(Array.from(files).map((f) => compressImage(f)));
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, fotoCantiere: [...(v.fotoCantiere || []), ...nuove] } : v)));
  }
  function removeFotoCantiere(id, idx) {
    setVani((prev) => prev.map((v) => (v.id === id ? { ...v, fotoCantiere: v.fotoCantiere.filter((_, i) => i !== idx) } : v)));
  }
  const montati = vani.filter((v) => v.montato).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontFamily: "Oswald", fontSize: 14, textTransform: "uppercase", color: C.brass, margin: 0 }}>
          Scheda cantiere — {montati}/{vani.length} montati
        </h2>
        <button onClick={() => apriPdfDaStampa()} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
          <Printer size={14} /> Stampa / PDF
        </button>
      </div>

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Field label={<span style={{ display: "flex", alignItems: "center", gap: 6 }}><Users size={13} /> Posatori</span>}>
            <input style={inputStyle} value={cantiere.posatori} onChange={(e) => setCantiere({ posatori: e.target.value })} placeholder="Nomi dei montatori" />
          </Field>
          <Field label={<span style={{ display: "flex", alignItems: "center", gap: 6 }}><CalendarDays size={13} /> Data prevista</span>}>
            <input type="date" style={inputStyle} value={cantiere.dataPrevista} onChange={(e) => setCantiere({ dataPrevista: e.target.value, dataConfermata: false })} />
          </Field>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {cantiere.agendaAggiornataIl ? (
            <div>
              <button onClick={handleAggiornaAgenda} style={{
                display: "flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${C.green}`,
                color: C.green, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12,
              }}>
                <CheckCircle2 size={13} /> Agenda aggiornata
              </button>
              <div style={{ fontSize: 10, color: C.textDim, marginTop: 4 }}>Aggiornato il {cantiere.agendaAggiornataIl}</div>
            </div>
          ) : (
            <button onClick={handleAggiornaAgenda} title="La data si sincronizza già in automatico con l'agenda" style={{
              display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`,
              color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12,
            }}>
              <CalendarDays size={13} /> Aggiorna agenda
            </button>
          )}
          {cantiere.dataConfermata ? (
            <button onClick={() => setCantiere({ dataConfermata: false })} style={{
              display: "flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${C.green}`,
              color: C.green, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12,
            }} title="Clicca per togliere la conferma">
              <ShieldCheck size={13} /> Data confermata
            </button>
          ) : (
            <button onClick={() => setCantiere({ dataConfermata: true })} disabled={!cantiere.dataPrevista} style={{
              display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`,
              color: cantiere.dataPrevista ? C.text : C.textDim, borderRadius: 6, padding: "8px 12px",
              cursor: cantiere.dataPrevista ? "pointer" : "not-allowed", fontSize: 12,
            }} title="I posatori e il cliente vedranno che la data di montaggio è confermata">
              <ShieldCheck size={13} /> Conferma data
            </button>
          )}
          {onCondividiPosatori && (
            <button onClick={onCondividiPosatori} style={{
              display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none",
              color: C.bg, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600,
            }} title="Genera un link che i posatori possono aprire per vedere ed aggiornare la scheda cantiere">
              <Link2 size={13} /> {codicePosatori ? "Aggiorna link posatori" : "Genera link posatori"}
            </button>
          )}
          {codicePosatori && onVerificaPosatori && (
            <button onClick={onVerificaPosatori} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
              Verifica aggiornamenti posatori
            </button>
          )}
        </div>
        {sincronizzazionePosatoriStato && <div style={{ fontSize: 12, color: C.textDim, marginTop: 8 }}>{sincronizzazionePosatoriStato}</div>}
        {codicePosatori && (
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Link2 size={14} color={C.textDim} />
            <code style={{ fontSize: 12, fontFamily: "IBM Plex Mono", color: C.text, background: C.surface2, padding: "6px 10px", borderRadius: 6, wordBreak: "break-all" }}>
              {typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}#posatori=${codicePosatori}` : `#posatori=${codicePosatori}`}
            </code>
            <button onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}#posatori=${codicePosatori}`)} style={{ background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 11 }}>
              Copia
            </button>
          </div>
        )}
      </section>

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, margin: 0 }}>Scheda riepilogo sopralluogo</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {mostraRiepilogo && (
              <button onClick={nuovoForoManuale} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }} title="Aggiungi un foro nel caso sia stato dimenticato al sopralluogo">
                <Plus size={14} /> Aggiungi foro
              </button>
            )}
            {onStampaRiepilogo && (
              <button onClick={onStampaRiepilogo} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
                <Printer size={14} /> Apri PDF
              </button>
            )}
            <button onClick={() => setMostraRiepilogo((v) => !v)} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
              {mostraRiepilogo ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {mostraRiepilogo ? "Nascondi" : "Mostra"} dettagli posizioni
            </button>
          </div>
        </div>
        <div style={{ fontSize: 11, color: C.textDim, marginTop: 8 }}>
          {modoSopralluogo === "cartaceo"
            ? "Sopralluogo cartaceo: foto del quaderno di posa, foto dei singoli fori, note generali."
            : "Tutti i dettagli raccolti al sopralluogo, posizione per posizione — colori, vetro, ferramenta, accessori."}
        </div>

        {mostraRiepilogo && modoSopralluogo === "cartaceo" && (
          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 16 }}>
            {noteSopralluogo && (
              <div>
                <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", color: C.brass, marginBottom: 6 }}>Note generali sopralluogo</div>
                <div style={{ fontSize: 13, color: C.text, whiteSpace: "pre-wrap" }}>{noteSopralluogo}</div>
              </div>
            )}

            <div>
              <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", color: C.brass, marginBottom: 6 }}>Quaderno di posa cartaceo</div>
              {(allegati || []).length === 0 ? (
                <div style={{ fontSize: 12, color: C.textDim }}>Nessuna foto del quaderno caricata.</div>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {allegati.map((a) => (
                    <a key={a.id} href="#" onClick={(e) => { e.preventDefault(); apriAllegato(a); }} style={{ cursor: "pointer" }}>
                      {a.immagine ? (
                        <img src={a.dati} alt={a.nome} style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                      ) : (
                        <div style={{ width: 90, height: 90, borderRadius: 6, border: `1px solid ${C.border}`, display: "flex", alignItems: "center", justifyContent: "center", color: C.textDim }}>
                          <FileText size={22} />
                        </div>
                      )}
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontFamily: "Oswald", fontSize: 12, textTransform: "uppercase", color: C.brass, marginBottom: 6 }}>Foto fori</div>
              {vani.length === 0 ? (
                <div style={{ fontSize: 12, color: C.textDim }}>Nessun foro ancora. Aggiungine uno con "Aggiungi foro" qui sopra.</div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {vani.map((v) => (
                    <div key={v.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                          <div style={{ fontFamily: "Oswald", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>{v.numero || "—"}</div>
                          <input
                            value={v.ambiente || ""}
                            onChange={(e) => aggiornaAmbienteForoManuale(v.id, e.target.value)}
                            placeholder="Nome vano/ambiente"
                            style={{ ...inputStyle, fontSize: 12, padding: "5px 8px", flex: 1, minWidth: 80 }}
                          />
                        </div>
                        <button onClick={() => rimuoviForoManuale(v.id)} style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "5px 7px", cursor: "pointer", flexShrink: 0 }}><Trash2 size={12} /></button>
                      </div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                        {(v.foto || []).map((f, i) => (
                          <div key={i} style={{ position: "relative", width: 90, height: 90 }}>
                            <img src={f} alt="" style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                            <button onClick={() => rimuoviFotoForoManuale(v.id, i)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 18, height: 18, color: "white", cursor: "pointer", fontSize: 11, lineHeight: "18px" }}>×</button>
                          </div>
                        ))}
                        <label style={{
                          width: 90, height: 90, border: `1px dashed ${C.brass}`, borderRadius: 6, display: "flex",
                          flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.brass, gap: 4,
                        }}>
                          {caricandoFotoForo === v.id ? <Loader2 size={16} /> : <Camera size={18} />}
                          <span style={{ fontSize: 9 }}>Foto</span>
                          <input type="file" accept="image/*" multiple capture="environment" onChange={(e) => { handleFotoForoManuale(v.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
                        </label>
                      </div>
                      <input
                        value={v.note || ""}
                        onChange={(e) => aggiornaNoteForoManuale(v.id, e.target.value)}
                        placeholder="Nota su questo foro..."
                        style={{ ...inputStyle, fontSize: 12, padding: "6px 10px" }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {mostraRiepilogo && modoSopralluogo !== "cartaceo" && (
          vani.length === 0 ? (
            <div style={{ color: C.textDim, fontSize: 12, marginTop: 12 }}>Nessuna posizione da riepilogare.</div>
          ) : (
            <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
              {vani.map((v) => (
                <div key={v.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <VanoDiagram larghezza={v.larghezza} altezza={v.altezza} numAnte={v.numAnte} tipo={v.tipo} apertoLato={v.apertoLato} />
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ fontFamily: "Oswald", fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{v.numero} · {v.ambiente}</div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: "4px 16px", fontSize: 12, color: C.text, marginBottom: 8 }}>
                      <div><span style={{ color: C.textDim }}>Tipo: </span>{tipoVisualizzato(v)}</div>
                      <div><span style={{ color: C.textDim }}>Misure: </span>{v.larghezza}×{v.altezza} mm</div>
                      <div><span style={{ color: C.textDim }}>Materiale: </span>{v.materiale}</div>
                      <div><span style={{ color: C.textDim }}>Colore: </span>{v.colore || "—"}</div>
                      <div><span style={{ color: C.textDim }}>Vetro: </span>{v.vetro || "—"}</div>
                      <div><span style={{ color: C.textDim }}>Apertura: </span>{v.apertoLato}{v.numAnte ? ` · ${v.numAnte} ante` : ""}</div>
                      <div><span style={{ color: C.textDim }}>Ferramenta: </span>{v.ferramenta}{v.coloreFerramenta ? ` (${v.coloreFerramenta})` : ""}</div>
                      <div><span style={{ color: C.textDim }}>Maniglia: </span>{v.tipoManiglia} · h. {v.altezzaManiglia}</div>
                      <div><span style={{ color: C.textDim }}>Coprifili: </span>int. {v.coprifiliInterni || "—"} / est. {v.coprifiliEsterni || "—"}</div>
                      {v.smontaggioVecchio === "Sì" && <div style={{ color: C.brass }}>Smontaggio vecchio serramento incluso</div>}
                    </div>

                    {v.note && <div style={{ fontSize: 12, color: C.textDim, marginBottom: 8, fontStyle: "italic" }}>Nota sopralluogo: {v.note}</div>}

                    {categorieDiVano(v).filter((c) => c !== "Serramento").length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
                        {v.cassonetto?.presente && (
                          <div style={{ fontSize: 12 }}><Chip>Cassonetto</Chip> {v.cassonetto.larghezza}×{v.cassonetto.altezza} mm, prof. {v.cassonetto.profondita || "—"} · {v.cassonetto.materiale || "—"} · {v.cassonetto.colore || "—"} {v.cassonetto.note ? `· ${v.cassonetto.note}` : ""}</div>
                        )}
                        {v.cellini?.presente && (
                          <div style={{ fontSize: 12 }}><Chip>Cellini</Chip> {v.cellini.larghezza}×{v.cellini.altezza} mm · {v.cellini.colore || "—"} · {v.cellini.modello || "—"} {v.cellini.note ? `· ${v.cellini.note}` : ""}</div>
                        )}
                        {v.tapparelle?.presente && (
                          <div style={{ fontSize: 12 }}><Chip>Tapparelle</Chip> {v.tapparelle.larghezza}×{v.tapparelle.altezza} mm · {v.tapparelle.colore || "—"} {v.tapparelle.note ? `· ${v.tapparelle.note}` : ""}</div>
                        )}
                        {v.zanzariere?.presente && (
                          <div style={{ fontSize: 12 }}><Chip>Zanzariere</Chip> {v.zanzariere.larghezza}×{v.zanzariere.altezza} mm · {v.zanzariere.colore || "—"} · {v.zanzariere.modello || "—"} · scorr. {v.zanzariere.scorrimento} {v.zanzariere.note ? `· ${v.zanzariere.note}` : ""}</div>
                        )}
                        {v.scuri?.presente && (
                          <div style={{ fontSize: 12 }}><Chip>Scuri</Chip> {v.scuri.larghezza}×{v.scuri.altezza} mm · {v.scuri.colore || "—"} · {v.scuri.modello || "—"} {v.scuri.note ? `· ${v.scuri.note}` : ""}</div>
                        )}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                      {(v.foto || []).map((f, i) => (
                        <div key={i} style={{ position: "relative", width: 50, height: 50 }}>
                          <img src={f} alt="" style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                          <button onClick={() => rimuoviFotoForoManuale(v.id, i)} style={{ position: "absolute", top: -5, right: -5, background: C.red, border: "none", borderRadius: "50%", width: 14, height: 14, color: "white", cursor: "pointer", fontSize: 9, lineHeight: "14px" }}>×</button>
                        </div>
                      ))}
                      <label style={{
                        width: 50, height: 50, border: `1px dashed ${C.brass}`, borderRadius: 6, display: "flex",
                        alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.brass,
                      }}>
                        {caricandoFotoForo === v.id ? <Loader2 size={13} /> : <Camera size={14} />}
                        <input type="file" accept="image/*" multiple capture="environment" onChange={(e) => { handleFotoForoManuale(v.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
                      </label>
                      <button onClick={() => rimuoviForoManuale(v.id)} title="Elimina questo foro" style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "5px 7px", cursor: "pointer" }}><Trash2 size={12} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </section>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
        <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, margin: 0 }}>Fori in cantiere</h3>
        <button onClick={nuovoForoManuale} style={{ display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12, fontFamily: "Oswald", fontWeight: 600 }} title="Aggiungi un foro nel caso sia stato dimenticato al sopralluogo">
          <Plus size={14} /> Aggiungi foro
        </button>
      </div>

      {vani.length === 0 ? (
        <div style={{ color: C.textDim, fontSize: 13, padding: 20, textAlign: "center", border: `1px dashed ${C.border}`, borderRadius: 10 }}>Nessun foro in cantiere.</div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {vani.map((v) => (
            <div key={v.id} style={{ background: C.surface, border: `1px solid ${v.montato ? C.green : C.border}`, borderRadius: 10, padding: 14, display: "flex", gap: 12, flexWrap: "wrap" }}>
              <button onClick={() => toggleMontato(v.id)} style={{ background: "none", border: "none", cursor: "pointer", color: v.montato ? C.green : C.textDim, flexShrink: 0 }}>
                {v.montato ? <CheckCircle2 size={26} /> : <Circle size={26} />}
              </button>
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <div style={{ fontFamily: "Oswald", fontWeight: 600, fontSize: 15, textDecoration: v.montato ? "line-through" : "none", color: v.montato ? C.textDim : C.text, whiteSpace: "nowrap" }}>
                    {v.numero}
                  </div>
                  <input
                    value={v.ambiente || ""}
                    onChange={(e) => aggiornaAmbienteForoManuale(v.id, e.target.value)}
                    placeholder="Nome vano/ambiente"
                    style={{ ...inputStyle, fontSize: 13, padding: "5px 8px", flex: 1, minWidth: 100 }}
                  />
                  <button onClick={() => rimuoviForoManuale(v.id)} title="Elimina questo foro" style={{ background: "transparent", border: `1px solid ${C.red}`, color: C.red, borderRadius: 6, padding: "5px 7px", cursor: "pointer", flexShrink: 0 }}><Trash2 size={13} /></button>
                </div>
                <div style={{ fontSize: 12, color: C.textDim, fontFamily: "IBM Plex Mono" }}>{tipoVisualizzato(v)} · {v.larghezza}×{v.altezza} mm · lato {v.apertoLato}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  {categorieDiVano(v).map((cat) => <Chip key={cat}>{cat}</Chip>)}
                </div>
                <input
                  style={{ ...inputStyle, marginTop: 8 }}
                  placeholder="Note di posa (es. rasatura da rifare, coprifili mancanti...)"
                  value={v.noteMontaggio}
                  onChange={(e) => updNote(v.id, e.target.value)}
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                  {(v.fotoCantiere || []).map((f, i) => (
                    <div key={i} style={{ position: "relative", width: 60, height: 60 }}>
                      <img src={f} alt="" style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                      <button onClick={() => removeFotoCantiere(v.id, i)} style={{ position: "absolute", top: -6, right: -6, background: C.red, border: "none", borderRadius: "50%", width: 16, height: 16, color: "white", cursor: "pointer", fontSize: 10, lineHeight: "16px" }}>×</button>
                    </div>
                  ))}
                  <label style={{
                    width: 60, height: 60, border: `1px dashed ${C.border}`, borderRadius: 6, display: "flex",
                    flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.textDim, gap: 2,
                  }}>
                    <Camera size={15} />
                    <span style={{ fontSize: 8 }}>Lavoro finito</span>
                    <input type="file" accept="image/*" multiple onChange={(e) => { handleFotoCantiere(v.id, e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <section style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <h3 style={{ fontFamily: "Oswald", fontSize: 13, textTransform: "uppercase", letterSpacing: "0.03em", color: C.brass, margin: 0 }}>Collaudo e firma cliente</h3>
          <button onClick={onStampaCollaudo} style={{ display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "8px 12px", cursor: "pointer", fontSize: 12 }}>
            <Printer size={14} /> Stampa collaudo
          </button>
        </div>
        <div style={{ fontSize: 11, color: C.textDim, marginBottom: 12 }}>Riprende automaticamente posizioni, note e foto già inserite nella scheda cantiere qui sopra — niente da ricompilare.</div>

        {vani.length === 0 ? (
          <div style={{ color: C.textDim, fontSize: 12, marginBottom: 12 }}>Nessuna posizione da riepilogare.</div>
        ) : (
          <div style={{ display: "grid", gap: 8, marginBottom: 16 }}>
            {vani.map((v) => (
              <div key={v.id} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                  <div style={{ fontFamily: "Oswald", fontSize: 13 }}>{v.numero} · {v.ambiente}</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {categorieDiVano(v).map((cat) => <Chip key={cat}>{cat}</Chip>)}
                  </div>
                </div>
                {v.noteMontaggio && <div style={{ fontSize: 12, color: C.textDim, marginBottom: 6 }}>{v.noteMontaggio}</div>}
                {(v.fotoCantiere || []).length > 0 ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {v.fotoCantiere.map((f, i) => (
                      <img key={i} src={f} alt="" style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: C.textDim, fontStyle: "italic" }}>Nessuna foto caricata per questa posizione.</div>
                )}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          <Field label="Nome cliente">
            <input style={inputStyle} value={collaudo.nomeCliente} onChange={(e) => setCollaudo({ nomeCliente: e.target.value })} placeholder="Nome e cognome" />
          </Field>
          <Field label="Data collaudo">
            <input type="date" style={inputStyle} value={collaudo.data} onChange={(e) => setCollaudo({ data: e.target.value })} />
          </Field>
        </div>

        <Field label="Firma cliente (con il dito o il mouse)">
          <SignaturePad value={collaudo.firma} onChange={(firma) => setCollaudo({ firma })} />
        </Field>
      </section>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
        <button onClick={onSalva} style={{
          background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "10px 20px",
          cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 13,
        }}>
          Salva
        </button>
        <button onClick={onLavoroCompletato} style={{
          display: "flex", alignItems: "center", gap: 6, background: C.brass, border: "none", color: C.bg, borderRadius: 6, padding: "10px 20px",
          cursor: "pointer", fontFamily: "Oswald", fontWeight: 600, fontSize: 13,
        }}>
          <CheckCircle2 size={15} /> Lavoro completato
        </button>
      </div>
    </div>
  );
}

// ---------- Pannello firma touch ----------

// ---------- Pannello firma touch ----------
function SignaturePad({ value, onChange }) {
  const canvasRef = React.useRef(null);
  const drawing = React.useRef(false);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = value;
    }
  }, []);

  function getPos(e) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const xRel = Math.min(Math.max(e.clientX - rect.left, 0), rect.width);
    const yRel = Math.min(Math.max(e.clientY - rect.top, 0), rect.height);
    return { x: (xRel / rect.width) * canvas.width, y: (yRel / rect.height) * canvas.height };
  }
  function onPointerDown(e) {
    e.preventDefault();
    const canvas = canvasRef.current;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* alcuni browser vecchi non supportano setPointerCapture: si prosegue comunque */ }
    drawing.current = true;
    const ctx = canvas.getContext("2d");
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }
  function onPointerMove(e) {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const { x, y } = getPos(e);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1C1E20";
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  function onPointerUp(e) {
    if (!drawing.current) return;
    drawing.current = false;
    try { canvasRef.current.releasePointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    onChange(canvasRef.current.toDataURL("image/png"));
  }
  function pulisci() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    onChange(null);
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={500} height={180}
        style={{ width: "100%", maxWidth: 500, height: 180, background: "#fff", borderRadius: 8, border: `1px solid ${C.border}`, touchAction: "none", cursor: "crosshair", userSelect: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <button onClick={pulisci} style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, background: C.surface2, border: `1px solid ${C.border}`, color: C.text, borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 12 }}>
        <Eraser size={13} /> Cancella firma
      </button>
    </div>
  );
}

// ---------- Print doc (semplice, condiviso) ----------

// ---------- Print doc (semplice, condiviso) ----------
function PrintDoc({ tab, cliente, vani, ordiniCategoria, vociOrdineExtra, mqPerCategoria, prezziMq, vociExtra, margine, sconto, calcolo, totale, cantiere, collaudo, soloCategoria, soloVendita, soloCollaudo, soloRiepilogo, modoSopralluogo, allegati, noteSopralluogo }) {
  const titles = {
    preventivo: soloVendita ? "PREVENTIVO CLIENTE" : "PREVENTIVO ISTANTANEO",
    ordine: "ORDINE FORNITORE",
    materiali: "STATO ORDINI MATERIALI",
    cantiere: soloCollaudo ? "COLLAUDO" : "SCHEDA CANTIERE",
    sopralluogo: "RIEPILOGO SOPRALLUOGO",
  };
  return (
    <div className="print-area" style={{ padding: 30, fontFamily: "Inter", color: "#111" }}>
      <h1 style={{ fontFamily: "Oswald" }}>{titles[tab]}</h1>
      <p>Cliente: {cliente.nome || "—"} · Indirizzo: {cliente.indirizzo || "—"} · Telefono: {cliente.telefono || "—"} · Data: {cliente.data || "—"}</p>

      {tab === "sopralluogo" && modoSopralluogo === "cartaceo" && (
        <div>
          {noteSopralluogo && (
            <div style={{ marginTop: 10 }}>
              <h3 style={{ fontFamily: "Oswald", margin: "0 0 4px" }}>Note generali sopralluogo</h3>
              <p style={{ fontSize: 12, margin: 0, whiteSpace: "pre-wrap" }}>{noteSopralluogo}</p>
            </div>
          )}
          <h3 style={{ fontFamily: "Oswald", marginTop: 16, marginBottom: 6 }}>Quaderno di posa cartaceo</h3>
          {(allegati || []).length === 0 ? (
            <p style={{ fontSize: 12 }}>Nessuna foto caricata.</p>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {allegati.filter((a) => a.immagine).map((a, i) => (
                <img key={i} src={a.dati} alt="" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 4 }} />
              ))}
            </div>
          )}
          <h3 style={{ fontFamily: "Oswald", marginTop: 16, marginBottom: 6 }}>Foto fori</h3>
          {vani.map((v) => (
            <div key={v.id} style={{ marginTop: 10, breakInside: "avoid" }}>
              <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 4px" }}>{v.numero || "—"}</p>
              {v.note && <p style={{ fontSize: 12, margin: "0 0 4px", fontStyle: "italic" }}>Nota: {v.note}</p>}
              {(v.foto || []).length === 0 ? (
                <p style={{ fontSize: 12, margin: 0 }}>Nessuna foto.</p>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {v.foto.map((f, i) => (
                    <img key={i} src={f} alt="" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 4 }} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "sopralluogo" && modoSopralluogo !== "cartaceo" && (
        <div>
          {vani.map((v) => (
            <div key={v.id} style={{ border: "1px solid #ccc", borderRadius: 6, padding: 12, marginTop: 12, breakInside: "avoid" }}>
              <h3 style={{ fontFamily: "Oswald", margin: "0 0 6px" }}>{v.numero} — {v.ambiente}</h3>
              <p style={{ margin: "2px 0", fontSize: 13 }}>
                {tipoVisualizzato(v)}, {v.materiale}, {v.colore}, {v.larghezza}×{v.altezza} mm, lato apertura {v.apertoLato}{v.numAnte ? `, ${v.numAnte} ante` : ""} · Smontaggio vecchio: {v.smontaggioVecchio}
              </p>
              <p style={{ margin: "2px 0", fontSize: 13 }}>Vetro: {v.vetro || "—"} · Telaio: {v.tipoTelaio || "—"}</p>
              <p style={{ margin: "2px 0", fontSize: 13 }}>Ferramenta: {v.ferramenta || "—"} ({v.coloreFerramenta || "—"}) · Maniglia: {v.tipoManiglia || "—"} a {v.altezzaManiglia || "—"} mm</p>
              <p style={{ margin: "2px 0", fontSize: 13 }}>Coprifili interni: {v.coprifiliInterni || "—"} · esterni: {v.coprifiliEsterni || "—"}</p>
              {v.cassonetto?.presente && <p style={{ margin: "2px 0", fontSize: 13 }}>Cassonetto: {v.cassonetto.larghezza}×{v.cassonetto.altezza}×{v.cassonetto.profondita} mm, {v.cassonetto.materiale}, {v.cassonetto.colore}</p>}
              {v.cellini?.presente && <p style={{ margin: "2px 0", fontSize: 13 }}>Cellini: {v.cellini.larghezza}×{v.cellini.altezza} mm, {v.cellini.modello}, {v.cellini.colore}</p>}
              {v.tapparelle?.presente && <p style={{ margin: "2px 0", fontSize: 13 }}>Tapparelle: {v.tapparelle.larghezza}×{v.tapparelle.altezza} mm, colore {v.tapparelle.colore} — {v.tapparelle.note}</p>}
              {v.zanzariere?.presente && <p style={{ margin: "2px 0", fontSize: 13 }}>Zanzariere: {v.zanzariere.larghezza}×{v.zanzariere.altezza} mm, colore {v.zanzariere.colore}, {v.zanzariere.modello}, scorrimento {v.zanzariere.scorrimento}</p>}
              {v.scuri?.presente && <p style={{ margin: "2px 0", fontSize: 13 }}>Scuri: {v.scuri.larghezza}×{v.scuri.altezza} mm, {v.scuri.modello}, {v.scuri.colore}</p>}
              {v.note && <p style={{ margin: "2px 0", fontSize: 13 }}>Note: {v.note}</p>}
              {v.foto?.length > 0 && (
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  {v.foto.map((f, i) => <img key={i} src={f} alt="" style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 4 }} />)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "materiali" && buildOrdineSections(vani, modoSopralluogo).map((g) => {
        const ord = ordiniCategoria?.[g.categoria] || {};
        return (
          <div key={g.categoria} style={{ marginTop: 16 }}>
            <h3 style={{ fontFamily: "Oswald" }}>{g.categoria}</h3>
            <p style={{ fontSize: 12 }}>Fornitore: {ord.fornitore || "—"} · Stato: {ord.stato || "—"}{ord.aggiornatoIl ? ` (agg. il ${ord.aggiornatoIl})` : ""} · Arrivo previsto: {ord.dataArrivo || "—"}</p>
            {g.items.length > 0 ? (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>{g.columns.map(([label]) => <th key={label} style={ptd}>{label}</th>)}</tr>
                </thead>
                <tbody>
                  {g.items.map((v) => (
                    <tr key={v.id}>
                      {g.columns.map(([label, fn]) => <td key={label} style={ptd}>{fn(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : ord.fileOrdine ? (
              <p style={{ fontSize: 12 }}>Ordine cartaceo: file "{ord.fileOrdine.nome}" caricato il {ord.fileOrdine.caricatoIl}.</p>
            ) : (
              <p style={{ fontSize: 12 }}>Nessun elemento.</p>
            )}
          </div>
        );
      })}

      {tab === "ordine" && buildOrdineSections(vani, modoSopralluogo).filter((sec) => !soloCategoria || sec.categoria === soloCategoria).map((sec) => {
        const vociCategoria = (vociOrdineExtra || []).filter((v) => v.categoria === sec.categoria);
        return (
          <div key={sec.key} style={{ marginTop: 16 }}>
            <h3 style={{ fontFamily: "Oswald" }}>{sec.title}</h3>
            {sec.items.length === 0 ? <p style={{ fontSize: 12 }}>Nessun elemento.</p> : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{sec.columns.map(([label]) => <th key={label} style={ptd}>{label}</th>)}</tr></thead>
                <tbody>
                  {sec.items.map((v) => (
                    <tr key={v.id}>{sec.columns.map(([label, fn]) => <td key={label} style={ptd}>{fn(v)}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            )}
            {vociCategoria.length > 0 && (
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 6 }}>
                <tbody>
                  {vociCategoria.map((v) => (
                    <tr key={v.id}><td style={ptd}>+ {v.descrizione}</td><td style={ptd}>{v.quantita}</td><td style={ptd}>{v.note}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}

      {tab === "preventivo" && !soloVendita && (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16 }}>
          <thead>
            <tr><th style={ptd}>Categoria</th><th style={ptd}>N. elementi</th><th style={ptd}>Quantità</th><th style={ptd}>Prezzo costo €</th><th style={ptd}>Subtotale €</th></tr>
          </thead>
          <tbody>
            {mqPerCategoria.filter((c) => c.count > 0).map((c) => {
              const prezzo = parseFloat(prezziMq?.[c.categoria]) || 0;
              return (
                <tr key={c.categoria}>
                  <td style={ptd}>{c.label}</td>
                  <td style={ptd}>{c.count}</td>
                  <td style={ptd}>{c.valore.toFixed(2)} {c.unit}</td>
                  <td style={ptd}>{prezzo.toFixed(2)}</td>
                  <td style={ptd}>{(c.valore * prezzo).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {tab === "preventivo" && soloVendita && (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16 }}>
          <thead>
            <tr><th style={ptd}>Categoria</th><th style={ptd}>Quantità</th><th style={ptd}>Prezzo unitario €</th><th style={ptd}>Subtotale €</th></tr>
          </thead>
          <tbody>
            {mqPerCategoria.filter((c) => c.count > 0).map((c) => {
              const prezzoVendita = (parseFloat(prezziMq?.[c.categoria]) || 0) * (1 + (parseFloat(margine) || 0) / 100);
              return (
                <tr key={c.categoria}>
                  <td style={ptd}>{c.label}</td>
                  <td style={ptd}>{c.valore.toFixed(2)} {c.unit}</td>
                  <td style={ptd}>{prezzoVendita.toFixed(2)}</td>
                  <td style={ptd}>{(c.valore * prezzoVendita).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {tab === "preventivo" && vociExtra && vociExtra.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10 }}>
          <thead><tr><th style={ptd}>Voce extra</th><th style={ptd}>Quantità</th><th style={ptd}>Prezzo unitario €</th><th style={ptd}>Totale €</th></tr></thead>
          <tbody>
            {vociExtra.map((e) => {
              const qta = parseFloat(e.quantita) || 0;
              const prezzoU = parseFloat(e.prezzoUnitario) || 0;
              return (
                <tr key={e.id}>
                  <td style={ptd}>{e.descrizione}</td>
                  <td style={ptd}>{qta}</td>
                  <td style={ptd}>{prezzoU.toFixed(2)}</td>
                  <td style={ptd}>{(qta * prezzoU).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {tab === "cantiere" && !soloCollaudo && !soloRiepilogo && (
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16 }}>
          <thead>
            <tr><th style={ptd}>Foro</th><th style={ptd}>Serramento</th><th style={ptd}>Misure</th><th style={ptd}>Montato</th></tr>
          </thead>
          <tbody>
            {vani.map((v) => (
              <tr key={v.id}>
                <td style={ptd}>{v.numero} — {v.ambiente}</td>
                <td style={ptd}>{tipoVisualizzato(v)}, {v.materiale}, {v.colore}</td>
                <td style={ptd}>{v.larghezza}×{v.altezza} mm</td>
                <td style={ptd}>{v.montato ? "Sì" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {tab === "cantiere" && soloRiepilogo && modoSopralluogo === "cartaceo" && (
        <div style={{ marginTop: 16 }}>
          <h2 style={{ fontFamily: "Oswald" }}>Scheda riepilogo sopralluogo</h2>
          {noteSopralluogo && (
            <div style={{ marginTop: 10 }}>
              <h3 style={{ fontFamily: "Oswald", margin: "0 0 4px" }}>Note generali sopralluogo</h3>
              <p style={{ fontSize: 12, margin: 0, whiteSpace: "pre-wrap" }}>{noteSopralluogo}</p>
            </div>
          )}
          <h3 style={{ fontFamily: "Oswald", marginTop: 16, marginBottom: 6 }}>Quaderno di posa cartaceo</h3>
          {(allegati || []).length === 0 ? (
            <p style={{ fontSize: 12 }}>Nessuna foto caricata.</p>
          ) : (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {allegati.filter((a) => a.immagine).map((a, i) => (
                <img key={i} src={a.dati} alt="" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 4 }} />
              ))}
            </div>
          )}
          <h3 style={{ fontFamily: "Oswald", marginTop: 16, marginBottom: 6 }}>Foto fori</h3>
          {vani.map((v) => (
            <div key={v.id} style={{ marginTop: 10, breakInside: "avoid" }}>
              <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 4px" }}>{v.numero || "—"}</p>
              {v.note && <p style={{ fontSize: 12, margin: "0 0 4px", fontStyle: "italic" }}>Nota: {v.note}</p>}
              {(v.foto || []).length === 0 ? (
                <p style={{ fontSize: 12, margin: 0 }}>Nessuna foto.</p>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {v.foto.map((f, i) => (
                    <img key={i} src={f} alt="" style={{ width: 110, height: 110, objectFit: "cover", borderRadius: 4 }} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "cantiere" && soloRiepilogo && modoSopralluogo !== "cartaceo" && (
        <div style={{ marginTop: 16 }}>
          <h2 style={{ fontFamily: "Oswald" }}>Scheda riepilogo sopralluogo</h2>
          {vani.map((v) => (
            <div key={v.id} style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid #ccc" }}>
              <h3 style={{ fontFamily: "Oswald", margin: "0 0 6px" }}>{v.numero} · {v.ambiente}</h3>
              <p style={{ fontSize: 12, margin: "2px 0" }}>
                Tipo: {tipoVisualizzato(v)} · Misure: {v.larghezza}×{v.altezza} mm · Materiale: {v.materiale} · Colore: {v.colore || "—"}
              </p>
              <p style={{ fontSize: 12, margin: "2px 0" }}>
                Vetro: {v.vetro || "—"} · Apertura: {v.apertoLato}{v.numAnte ? ` · ${v.numAnte} ante` : ""}
              </p>
              <p style={{ fontSize: 12, margin: "2px 0" }}>
                Ferramenta: {v.ferramenta}{v.coloreFerramenta ? ` (${v.coloreFerramenta})` : ""} · Maniglia: {v.tipoManiglia} · h. {v.altezzaManiglia}
              </p>
              <p style={{ fontSize: 12, margin: "2px 0" }}>
                Coprifili: int. {v.coprifiliInterni || "—"} / est. {v.coprifiliEsterni || "—"}
                {v.smontaggioVecchio === "Sì" ? " · Smontaggio vecchio serramento incluso" : ""}
              </p>
              {v.note && <p style={{ fontSize: 12, margin: "2px 0", fontStyle: "italic" }}>Nota: {v.note}</p>}
              {v.cassonetto?.presente && <p style={{ fontSize: 12, margin: "2px 0" }}>Cassonetto: {v.cassonetto.larghezza}×{v.cassonetto.altezza}×{v.cassonetto.profondita} mm, {v.cassonetto.materiale}, {v.cassonetto.colore}</p>}
              {v.cellini?.presente && <p style={{ fontSize: 12, margin: "2px 0" }}>Cellini: {v.cellini.larghezza}×{v.cellini.altezza} mm, {v.cellini.colore}, {v.cellini.modello}</p>}
              {v.tapparelle?.presente && <p style={{ fontSize: 12, margin: "2px 0" }}>Tapparelle: {v.tapparelle.larghezza}×{v.tapparelle.altezza} mm, {v.tapparelle.colore}</p>}
              {v.zanzariere?.presente && <p style={{ fontSize: 12, margin: "2px 0" }}>Zanzariere: {v.zanzariere.larghezza}×{v.zanzariere.altezza} mm, {v.zanzariere.colore}, {v.zanzariere.modello}, scorrimento {v.zanzariere.scorrimento}</p>}
              {v.scuri?.presente && <p style={{ fontSize: 12, margin: "2px 0" }}>Scuri: {v.scuri.larghezza}×{v.scuri.altezza} mm, {v.scuri.colore}, {v.scuri.modello}</p>}
            </div>
          ))}
        </div>
      )}

      {tab === "preventivo" && !soloVendita && (
        <div style={{ marginTop: 16, fontSize: 13 }}>
          <p style={{ margin: "2px 0" }}>Totale costi: € {calcolo.totaleCosti.toFixed(2)}</p>
          <p style={{ margin: "2px 0" }}>Margine ({margine}%){calcolo.scontoImporto > 0 ? " dopo lo sconto" : ""}: € {calcolo.margineNetto.toFixed(2)}</p>
          {calcolo.scontoImporto > 0 && <p style={{ margin: "2px 0" }}>Sconto ({sconto}%): − € {calcolo.scontoImporto.toFixed(2)}</p>}
          <p style={{ margin: "6px 0 0", fontWeight: 700, fontSize: 15 }}>Totale preventivo: € {calcolo.totale.toFixed(2)}</p>
        </div>
      )}
      {tab === "preventivo" && soloVendita && (
        <div style={{ marginTop: 16, fontSize: 13 }}>
          {calcolo.scontoImporto > 0 && <p style={{ margin: "2px 0" }}>Sconto applicato ({sconto}%): − € {calcolo.scontoImporto.toFixed(2)}</p>}
          <p style={{ margin: "6px 0 0", fontWeight: 700, fontSize: 16 }}>Totale preventivo: € {calcolo.totale.toFixed(2)}</p>
        </div>
      )}
      {tab === "cantiere" && (
        <>
          {!soloCollaudo && <p style={{ marginTop: 16 }}>Posatori: {cantiere?.posatori || "—"} · Data prevista: {cantiere?.dataPrevista || "—"}</p>}

          <h2 style={{ fontFamily: "Oswald", marginTop: soloCollaudo ? 0 : 24 }}>Collaudo — posizioni installate</h2>
          {vani.map((v) => (
            <div key={v.id || v.numero} style={{ marginTop: 10, fontSize: 12, breakInside: "avoid" }}>
              <strong>{v.numero} — {v.ambiente}</strong>: {(v.categorie || categorieDiVano(v)).join(", ")}
              {(v.noteMontaggio || v.note) ? ` · Note: ${v.noteMontaggio || v.note}` : ""}
              {((v.fotoCantiere || v.foto) || []).length > 0 && (
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  {(v.fotoCantiere || v.foto).map((f, i) => (
                    <img key={i} src={f} alt="" style={{ width: 70, height: 70, objectFit: "cover", borderRadius: 4 }} />
                  ))}
                </div>
              )}
            </div>
          ))}

          <div style={{ marginTop: 30, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div>
              <p style={{ fontSize: 12, margin: 0 }}>Cliente: {collaudo?.nomeCliente || "—"}</p>
              <p style={{ fontSize: 12, margin: 0 }}>Data collaudo: {collaudo?.data || "—"}</p>
            </div>
            <div style={{ textAlign: "center" }}>
              {collaudo?.firma ? (
                <img src={collaudo.firma} alt="Firma cliente" style={{ height: 80, borderBottom: "1px solid #333" }} />
              ) : (
                <div style={{ width: 240, borderBottom: "1px solid #333", height: 80 }} />
              )}
              <p style={{ fontSize: 11, margin: "4px 0 0" }}>Firma cliente per accettazione</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
const ptd = { border: "1px solid #ccc", padding: 8, textAlign: "left", fontSize: 12 };
