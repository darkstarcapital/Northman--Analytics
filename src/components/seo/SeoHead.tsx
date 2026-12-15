import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  buildNotFoundSeoMetadata,
  buildRouteSeoMetadata,
  isKnownAppRouteShape,
} from '../../utils/seo';

interface SeoHeadProps {
  title?: string;
  description?: string;
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function removeCanonicalLink(): void {
  const el = document.head.querySelector('link[rel="canonical"]');
  if (el) el.remove();
}

function upsertJsonLdScript(schemas: Array<Record<string, unknown>>): void {
  const existing = document.getElementById('northman-jsonld');
  if (schemas.length === 0) {
    if (existing) existing.remove();
    return;
  }
  let scriptEl = existing as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = 'northman-jsonld';
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }
  scriptEl.textContent = JSON.stringify(schemas.length === 1 ? schemas[0] : schemas);
}

export function SeoHead({ title, description }: SeoHeadProps = {}) {
  const { pathname } = useLocation();

  useEffect(() => {
    const known = isKnownAppRouteShape(pathname);
    const meta = known
      ? buildRouteSeoMetadata(pathname, undefined, { title, description })
      : buildNotFoundSeoMetadata();
    document.title = meta.title;
    upsertMetaTag('name', 'description', meta.description);
    upsertMetaTag('name', 'robots', meta.robots);
    upsertMetaTag('property', 'og:title', meta.title);
    upsertMetaTag('property', 'og:description', meta.description);
    upsertMetaTag('property', 'og:type', meta.ogType);
    upsertMetaTag('property', 'og:url', meta.canonicalUrl);
    upsertMetaTag('property', 'og:site_name', 'NorthMan Analytics');
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', meta.title);
    upsertMetaTag('name', 'twitter:description', meta.description);
    if (known) {
      upsertCanonicalLink(meta.canonicalUrl);
    } else {
      removeCanonicalLink();
    }
    upsertJsonLdScript(meta.jsonLd);
  }, [pathname, title, description]);

  return null;
}
