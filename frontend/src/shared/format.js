export const CURRENCY = 'BRL'; // change to USD, EUR, ...
export const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });

// Supabase serves the stored file as is (the browser already shrinks photos before upload).
// Older photos still on Cloudinary keep their on-the-fly thumbnail.
export const thumb = (url) =>
  url.includes('res.cloudinary.com')
    ? url.replace('/upload/', '/upload/c_fill,w_480,h_360,q_auto,f_auto/')
    : url;

export const roleLabel = {
  admin: 'Administrator',
  user: 'Regular user'
};
