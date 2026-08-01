import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  // eslint-disable-next-line no-console
  console.error(
    "Mancano VITE_SUPABASE_URL o VITE_SUPABASE_KEY. Su Vercel vanno aggiunte in Project Settings > Environment Variables."
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);

// Traduce una "chiave logica" (com'era usata dentro Claude) nella
// tabella/colonna reale su Supabase dove quel dato vive davvero.
function risolviDestinazione(key) {
  if (key === "serramenti-progetti") {
    return { table: "impostazioni", column: "id", value: 1 };
  }
  if (key.startsWith("cliente:")) {
    return { table: "condivisioni_cliente", column: "codice", value: key.slice("cliente:".length) };
  }
  if (key.startsWith("posatori:")) {
    return { table: "condivisioni_posatori", column: "codice", value: key.slice("posatori:".length) };
  }
  throw new Error(`Chiave di storage non riconosciuta: ${key}`);
}

// Stessa "forma" del window.storage usato prima (get/set), ma che scrive
// e legge davvero dal database Supabase invece che dentro Claude.
export const storage = {
  async get(key) {
    const { table, column, value } = risolviDestinazione(key);
    const { data, error } = await supabase.from(table).select("data").eq(column, value).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return { value: JSON.stringify(data.data) };
  },
  async set(key, valueString) {
    const { table, column, value } = risolviDestinazione(key);
    const parsed = JSON.parse(valueString);
    const { error } = await supabase
      .from(table)
      .upsert({ [column]: value, data: parsed, updated_at: new Date().toISOString() });
    if (error) throw error;
    return true;
  },
};
