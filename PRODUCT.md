# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who want a personal anime watch diary on mobile or desktop. The public experience must not claim that the product is limited to two fixed profiles: one account can have multiple profiles, each with its own records.

## Product Purpose

Anime Plays records anime watched, episode progress, ratings, notes, favorites, and a watchlist so the user can return to their viewing history and pick up where they left off. There are no sharing features.

## Positioning

A personal anime diary for recording viewing, progress, and opinions. A distinct market position beyond that is not confirmed.

## Operating Context

Mobile-first personal use, with records stored in PostgreSQL (Neon) and accounts handled by Neon Auth. Title data comes from AniList as the primary anime data source, with TMDB as a complement for Portuguese text, images, seasons, and episodes when a conservative match (type, year, exact normalized title) exists.

## Capabilities and Constraints

The repository includes account authentication, multiple profiles per account (with bio, banner, and avatar upload), profile-aware records including joint registration for several profiles at once, rating and review flows, watchlists with want-to-watch/watching/paused/dropped/completed statuses and start/completion dates, library filters and sorting, a real activity history derived from records, detail pages with AniList relations/characters/staff, a unified top-ten list, episode tracking, personal profile tags, editorial lists with per-profile saved lists, a monthly retrospective with no sharing, per-profile settings, a Portuguese/English interface, and optional UI sounds (off by default). The interface has been revamped in a vibrant streaming style (indigo/violet surfaces, pink-to-orange fox gradient, cyan accents, poster cards with textual status chips and progress bars, empty states, loading skeletons, visible focus and reduced-motion support), and a landing page exists at `/landing` for evaluation before any decision to replace the entry route; `/` still redirects to profile selection. Avoid presenting sample content or statistics as real user data.

## Brand Commitments

Preserve the Anime Plays name. Use the fox mask artwork supplied by the user as the logo. The approved visual direction is a vibrant streaming style. Brand voice and other binding identity rules are not documented.

## Evidence on Hand

README.md documents the current product, setup, and approved plan. The root route currently redirects to profile selection; the public landing page lives at `/landing` pending evaluation.

## Open Decisions

Any durable differentiator and brand references beyond the name, supplied logo, and vibrant streaming direction remain unconfirmed.
