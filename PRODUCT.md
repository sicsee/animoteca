# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who want a personal anime collection tracker on mobile or desktop. One account is one library: there are no profiles.

## Product Purpose

Animoteca records anime by status only (watching, want to watch, watched, paused, dropped) with 5-star ratings, reviews, favorites (max 3) and a Top 10. No episode tracking and no sharing features. New sign-ups confirm their email by code before entering; accounts created before email confirmation are not locked out.

## Positioning

A personal anime collection ("sua coleção de animes") for recording status and opinions.

## Operating Context

Mobile-first personal use, with records stored in PostgreSQL (Neon) and accounts handled by Neon Auth. Title data comes from AniList as the primary anime data source, with TMDB as a complement for Portuguese text, images, seasons, and episodes when a conservative match (type, year, exact normalized title) exists.

## Capabilities and Constraints

Account authentication (Neon Auth, email confirmation for new sign-ups), status-only tracking with colors per status, AniList-first discovery with conservative TMDB complement, library filters, editorial lists, activity history, monthly retrospective, Top 10, new-season bell with clear-notifications, Portuguese/English interface and optional UI sounds (off by default). Desktop uses a left sidebar; mobile uses a floating dock and is the approved reference. No landing page: signed-out entry is a cover mosaic plus sheet. Avoid presenting sample content or statistics as real user data.

## Brand Commitments

The app is **Animoteca** (chosen by Nicolas on 2026-12-28, replacing Anime Plays). Use the fox mask artwork supplied by the user as the logo. Identity: indigo ink background, cream/gold secondary, red sun accent; no generic AI-slop gradients/glow/glass.

## Evidence on Hand

README.md documents the current product, setup and deploy. Signed-in users land directly on the home; signed-out users see the cover mosaic entry.

## Open Decisions

Any durable differentiator and brand references beyond the name, supplied logo, and vibrant streaming direction remain unconfirmed.
