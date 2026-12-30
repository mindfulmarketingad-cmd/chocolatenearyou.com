/**
 * Original listing-page paragraphs built only from fields already on the
 * listing record. Nothing here invents products, dates, owners or awards.
 */
import { DAYS, stripEmoji } from './listings.mjs';

const STOP = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'as', 'is', 'it', 'its', 'this', 'that', 'are', 'was', 'be', 'has', 'have', 'not', 'no']);

export function wordCount(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

function hash(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

function pick(seed, list) {
  if (!list.length) return '';
  return list[hash(seed) % list.length];
}

function joinNatural(words) {
  const items = words.filter(Boolean);
  if (items.length <= 1) return items[0] || '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function cap(s) {
  const t = String(s || '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

function tidy(text) {
  return stripEmoji(String(text || ''))
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\.{2,}/g, '.')
    .trim();
}

function prettyHour(value) {
  return String(value || '')
    .replace(/(\d)(AM|PM)/gi, '$1 $2')
    .replace(/\s*-\s*/g, ' to ')
    .replace(/\s*\/\s*/g, ', ');
}

function hoursSummary(hours) {
  if (!hours) return null;
  const groups = [];
  for (const day of DAYS) {
    const text = hours[day] ? prettyHour(hours[day]) : null;
    if (!text) continue;
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.days.push(day);
    else groups.push({ text, days: [day] });
  }
  if (!groups.length) return null;
  return groups.map((g) => {
    const label = g.days.length === 1
      ? cap(g.days[0])
      : `${cap(g.days[0])} to ${cap(g.days[g.days.length - 1])}`;
    return `${label}: ${g.text}`;
  }).join('; ');
}

function closedDays(hours) {
  if (!hours) return [];
  return DAYS.filter((d) => /^closed$/i.test(String(hours[d] || '').trim()));
}

function openDayCount(hours) {
  if (!hours) return 0;
  return DAYS.filter((d) => hours[d] && !/^closed$/i.test(String(hours[d]).trim())).length;
}

function fiveStarShare(listing) {
  const r = listing.reviewsPerScore;
  if (!r) return null;
  const total = [1, 2, 3, 4, 5].reduce((s, k) => s + (Number(r[k]) || 0), 0);
  if (total < 10) return null;
  return Math.round(((Number(r[5]) || 0) / total) * 100);
}

function subtypeList(listing) {
  return String(listing.subtypes || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function addressLine(listing) {
  return listing.fullAddress || [listing.street, listing.city, listing.stateCode, listing.postalCode].filter(Boolean).join(', ');
}

function sentencesFor(listing, nearby) {
  const seed = listing.id || listing.slug || listing.name;
  const name = listing.name;
  const city = listing.city;
  const state = listing.state;
  const st = listing.stateCode;
  const category = listing.category ? listing.category.toLowerCase() : null;
  const subtypes = subtypeList(listing);
  const extraTypes = subtypes.filter((s) => s.toLowerCase() !== (listing.category || '').toLowerCase());
  const address = addressLine(listing);
  const street = listing.street;
  const hours = hoursSummary(listing.hours);
  const closed = closedDays(listing.hours);
  const openDays = openDayCount(listing.hours);
  const features = listing.features || [];
  const services = listing.serviceOptions || [];
  const payments = listing.payments || [];
  const fiveShare = fiveStarShare(listing);
  const near = (nearby || []).filter((n) => n && n.name && n.name !== name).slice(0, 3);
  const out = [];

  const openers = [
    `${name} is listed in ${city}, ${state}${street ? ` at ${street}` : ''}.`,
    `Shoppers looking in ${city}, ${st} will find ${name}${street ? ` on ${street}` : ` in ${city}`}.`,
    `This directory entry covers ${name}, a ${category || 'listed business'} in ${city}, ${state}${street ? ` at ${street}` : ''}.`,
    `${name} appears in our ${city} listings for ${state}${address ? `, with the address ${address}` : ''}.`,
    `In ${city}, ${state}, ${name} is one of the businesses recorded${street ? ` at ${street}` : ''}.`,
    `${city}, ${st} is the city on file for ${name}${listing.postalCode ? `, ZIP ${listing.postalCode}` : ''}${street ? `, at ${street}` : ''}.`,
    `The public listing for ${name} places it in ${city}, ${state}${street ? ` at ${street}` : ''}.`,
    `${name} is recorded for ${city}, ${state}${category ? ` under the Google category ${category}` : ''}${street ? ` at ${street}` : ''}.`,
  ];
  const opener = pick(`${seed}:open`, openers);
  out.push(opener);

  if (category && extraTypes.length) {
    const catLines = [
      `Google currently classifies the business as a ${category}, and the subtypes also mention ${joinNatural(extraTypes.slice(0, 3).map((s) => s.toLowerCase()))}.`,
      `The category on file is ${category}. Additional subtypes listed are ${joinNatural(extraTypes.slice(0, 4).map((s) => s.toLowerCase()))}.`,
      `Its Google category reads ${category}, with related subtypes ${joinNatural(extraTypes.slice(0, 3).map((s) => s.toLowerCase()))}.`,
      `According to the category data, ${name} is tagged as a ${category} and also as ${joinNatural(extraTypes.slice(0, 2).map((s) => s.toLowerCase()))}.`,
    ];
    out.push(pick(`${seed}:cat`, catLines));
  } else if (category && !opener.toLowerCase().includes(category)) {
    out.push(pick(`${seed}:catonly`, [
      `Google currently classifies the business as a ${category}.`,
      `The category on file is ${category}.`,
      `Its Google category reads ${category}.`,
    ]));
  }

  if (listing.rating) {
    const reviews = listing.reviews ? `${listing.reviews.toLocaleString('en-US')} Google review${listing.reviews === 1 ? '' : 's'}` : null;
    const ratingLines = [
      `The Google rating on file is ${listing.rating.toFixed(1)} out of 5${reviews ? ` from ${reviews}` : ''}.`,
      `${name} shows a ${listing.rating.toFixed(1)} average${reviews ? ` across ${reviews}` : ' on Google'}.`,
      `Visitors have left a ${listing.rating.toFixed(1)} Google score${reviews ? `, based on ${reviews}` : ''}.`,
      `On Google, the recorded average is ${listing.rating.toFixed(1)}${reviews ? ` from ${reviews}` : ''}.`,
    ];
    let rating = pick(`${seed}:rate`, ratingLines);
    if (fiveShare != null) {
      rating += pick(`${seed}:five`, [
        ` ${fiveShare}% of the star ratings in the breakdown are five-star reviews.`,
        ` The star breakdown shows ${fiveShare}% five-star ratings.`,
        ` Five-star ratings make up ${fiveShare}% of the recorded review spread.`,
      ]);
    }
    out.push(rating);
  } else {
    out.push(pick(`${seed}:norate`, [
      `No Google rating is on file for ${name} yet.`,
      `${name} does not have a Google rating in the current data.`,
      `A Google rating has not been recorded for this listing.`,
    ]));
  }

  if (hours) {
    const hourLines = [
      `Listed hours are ${hours}.`,
      `The hours on file read ${hours}.`,
      `Opening times currently listed: ${hours}.`,
      `Hours from the public listing: ${hours}.`,
    ];
    let hourSentence = pick(`${seed}:hours`, hourLines);
    if (closed.length && closed.length < 7 && hash(`${seed}:closedbit`) % 2 === 0) {
      hourSentence += ` The listing shows the shop closed on ${joinNatural(closed.map((d) => `${cap(d)}s`))}.`;
    } else if (openDays === 7 && hash(`${seed}:sevenday`) % 3 === 0) {
      hourSentence += ' Hours are listed for all seven days of the week.';
    }
    out.push(hourSentence);
  } else {
    out.push(pick(`${seed}:nohours`, [
      `Hours are not listed for ${name}, so it is worth calling ahead before a visit.`,
      `No opening hours are recorded for this listing.`,
      `${name} has no hours on file in the current data.`,
    ]));
  }

  if (features.length) {
    out.push(pick(`${seed}:feat`, [
      `Speciality tags drawn from the listing data include ${joinNatural(features.slice(0, 3).map((f) => f.toLowerCase()))}.`,
      `The tags associated with this record are ${joinNatural(features.slice(0, 3).map((f) => f.toLowerCase()))}.`,
      `From the category and listing text, the directory tags this shop for ${joinNatural(features.slice(0, 3).map((f) => f.toLowerCase()))}.`,
    ]));
  }

  if (services.length) {
    out.push(pick(`${seed}:svc`, [
      `Service options marked on the listing include ${joinNatural(services.slice(0, 4).map((s) => s.toLowerCase()))}.`,
      `The about data lists these service options: ${joinNatural(services.slice(0, 4).map((s) => s.toLowerCase()))}.`,
      `Recorded service options are ${joinNatural(services.slice(0, 4).map((s) => s.toLowerCase()))}.`,
    ]));
  }

  if (payments.length) {
    out.push(pick(`${seed}:pay`, [
      `Payment methods noted on the listing include ${joinNatural(payments.slice(0, 4).map((s) => s.toLowerCase()))}.`,
      `The listing records payment options such as ${joinNatural(payments.slice(0, 4).map((s) => s.toLowerCase()))}.`,
      `Accepted payment methods on file: ${joinNatural(payments.slice(0, 4).map((s) => s.toLowerCase()))}.`,
    ]));
  }

  if (listing.priceRange) {
    out.push(`The price range on file is ${listing.priceRange}.`);
  }

  const contactBits = [];
  if (listing.phone) contactBits.push(`phone ${listing.phone}`);
  if (listing.website) {
    let host = listing.website;
    try { host = new URL(listing.website).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
    contactBits.push(`website ${host}`);
  }
  if (contactBits.length) {
    out.push(pick(`${seed}:contact`, [
      `Contact details on file include ${joinNatural(contactBits)}.`,
      `${name} lists ${joinNatural(contactBits)} in the current data.`,
      `You can use the ${joinNatural(contactBits)} recorded for this listing.`,
    ]));
  } else {
    out.push(`No phone number or website is listed for ${name} in the current data.`);
  }

  if (listing.verified && hash(`${seed}:ver`) % 3 === 0) {
    out.push(pick(`${seed}:verline`, [
      `The Google listing is marked verified.`,
      `This record is flagged as a verified Google listing.`,
    ]));
  }

  if (near.length) {
    const nearBits = near.map((n) => {
      const miles = Number.isFinite(n.miles) ? ` (${n.miles < 0.1 ? 'under 0.1' : n.miles.toFixed(1)} miles)` : '';
      const rating = n.rating ? `, rated ${n.rating.toFixed(1)}` : '';
      return `${n.name}${miles}${rating}`;
    });
    out.push(pick(`${seed}:near`, [
      `Other listings in ${city} include ${joinNatural(nearBits)}.`,
      `Nearby shops recorded in the same city include ${joinNatural(nearBits)}.`,
      `In ${city}, other directory entries include ${joinNatural(nearBits)}.`,
      `Same-city listings close to this record include ${joinNatural(nearBits)}.`,
    ]));
  } else {
    out.push(pick(`${seed}:alone`, [
      `No other chocolate shop is currently listed in ${city}, ${state}.`,
      `${name} is the only directory listing currently recorded for ${city}.`,
      `The ${city} city page does not currently list another shop beside this record.`,
    ]));
  }

  out.push(pick(`${seed}:close`, [
    `Details above come only from the public listing fields stored for ${name}.`,
    `This paragraph restates the address, category, rating, hours and contact fields on file for ${name} in ${city}.`,
    `Use the hours, phone and map on this page, which are taken from the same listing record for ${name}.`,
    `Nothing in this summary goes beyond the stored listing data for ${name} in ${city}, ${st}.`,
  ]));

  return out.map(tidy).filter(Boolean);
}

function assemble(sentences, seed) {
  const start = hash(`${seed}:rot`) % sentences.length;
  const rotated = sentences.slice(start).concat(sentences.slice(0, start));
  // Keep the location opener first so the paragraph still reads as a listing note.
  const ordered = [sentences[0], ...rotated.filter((s) => s !== sentences[0])];
  return ordered;
}

export function generateListingAbout(listing, nearby = []) {
  const seed = listing.id || listing.slug || listing.name;
  let sentences = assemble(sentencesFor(listing, nearby), seed);
  let text = tidy(sentences.join(' '));
  let words = wordCount(text);

  const extras = [];
  if (listing.street && !text.includes(listing.street)) extras.push(`The street address on file is ${listing.street}.`);
  if (listing.postalCode && !text.includes(String(listing.postalCode))) extras.push(`The ZIP code recorded is ${listing.postalCode}.`);
  if (listing.timeZone) extras.push(`The time zone on file is ${listing.timeZone.replace(/_/g, ' ')}.`);
  if (listing.businessStatus && listing.businessStatus !== 'OPERATIONAL') {
    extras.push(`The business status on file is ${listing.businessStatus.toLowerCase().replace(/_/g, ' ')}.`);
  }
  if (listing.fullAddress) extras.push(`The full address on file is ${listing.fullAddress}.`);
  if (listing.stateCode) extras.push(`The state code recorded for this listing is ${listing.stateCode}.`);

  let extraIdx = 0;
  while (words < 80 && extraIdx < extras.length) {
    text = tidy(`${text} ${extras[extraIdx++]}`);
    words = wordCount(text);
  }

  while (words > 150 && sentences.length > 4) {
    sentences = sentences.slice(0, -1);
    text = tidy(sentences.join(' '));
    words = wordCount(text);
  }

  if (words > 150) {
    const tokens = text.split(/\s+/);
    text = tidy(tokens.slice(0, 150).join(' '));
    if (!/[.!?]$/.test(text)) text += '.';
    words = wordCount(text);
  }

  if (words < 80) {
    text = tidy(`${text} The city and state on this page are ${listing.city}, ${listing.state}, matching the listing record.`);
  }

  return tidy(text);
}

export function contentTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));
}

export function ngrams(tokens, n = 5) {
  const grams = new Set();
  for (let i = 0; i <= tokens.length - n; i++) grams.add(tokens.slice(i, i + n).join(' '));
  return grams;
}

export function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
