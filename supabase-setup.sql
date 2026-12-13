-- Booth No. 7: storage for the long-distance booth.
-- Paste this into Supabase → SQL Editor → New query, then click Run.

-- A public bucket for booth photos: JPEGs only, 1 MB max each.
-- "Public" means anyone with a photo's exact link can view it. Links use a
-- random booth id (like 3f9c…-…), so they can't be guessed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('booths', 'booths', true, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

-- The website may ADD photos, only with the booth's file names:
--   <booth id>/a1.jpg … a4.jpg  (the first person's half)
--   <booth id>/b1.jpg … b4.jpg  (the friend's half)
-- There are no update or delete rules, so once a photo is saved nobody can
-- replace or remove it from the website.
create policy "booth no 7 can add photos"
on storage.objects for insert
to anon
with check (
  bucket_id = 'booths'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[ab][1-4]\.jpg$'
);

-- ---------------------------------------------------------------------
-- Scan-to-phone sharing (added later). Run this part too.
-- A second public bucket for finished strips and GIFs, 6 MB max each.
-- Files go in a random folder (like 3f9c…-…/strip.jpg), so links can't be
-- guessed. Like the booth photos, nothing can be replaced or deleted from
-- the website.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shares', 'shares', true, 6291456, array['image/jpeg', 'image/gif'])
on conflict (id) do nothing;

create policy "booth no 7 can share strips"
on storage.objects for insert
to anon
with check (
  bucket_id = 'shares'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(strip\.jpg|booth\.gif)$'
);
