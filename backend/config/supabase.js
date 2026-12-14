import { createClient } from '@supabase/supabase-js'
import 'dotenv/config';
// Ideal: usar variáveis de ambiente (Vite: arquivo .env com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY)
const SUPABASE_DATABASE_URL = process.env.SUPABASE_DATABASE_URL
const SUPABASE_PUBLISH_KEY = process.env.SUPABASE_PUBLISH_KEY

const supabase = createClient(
  SUPABASE_DATABASE_URL,
  SUPABASE_PUBLISH_KEY,
   {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  )
export default supabase
