"use client";
import { supabase } from '@/lib/supabase';
import { createCentreCache } from '@/lib/centre-cache.mjs';

const fields = 'id,title,body,published_at,cover_image_url,competition_id,team_id';
const legacyFields = 'id,title,body,published_at';
function missingMetadata(error) { return ['42703', 'PGRST204'].includes(error?.code); }
async function fetchPublished(id) {
  if (!supabase) throw new Error('News unavailable');
  const query = (columns) => {
    const request = supabase.from('news_posts').select(columns).lte('published_at', new Date().toISOString());
    return id === 'latest' ? request.order('published_at', { ascending: false }).limit(50) : request.eq('id', id).maybeSingle();
  };
  let result = await query(fields);
  if (missingMetadata(result.error)) result = await query(legacyFields);
  if (result.error) throw result.error;
  return id === 'latest' ? result.data || [] : { post: result.data || null };
}
const cache = createCentreCache(fetchPublished, 30000, 32);
export const getNews = (options) => cache.read('latest', options);
export const peekNews = (options) => cache.peek('latest', options);
export const getNewsArticle = (id, options) => cache.read(id, options);
export function peekNewsArticle(id) {
  const cached = cache.peek(id);
  if (cached) return cached;
  const post = peekNews()?.find((entry) => entry.id === id);
  return post ? { post } : null;
}
export function warmNewsArticle(id) { void getNewsArticle(id).catch(() => {}); }
