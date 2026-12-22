import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asCached,
  asCity,
  cacheKey,
  citiesFrom,
  conditionOf,
  forecastUrl,
  FRESH_FOR,
  isFresh,
  searchUrl,
  weatherFrom,
} from '../plugins/weather/main.js';

const TEHRAN = { name: 'تهران', region: 'استان تهران، ایران', latitude: 35.69, longitude: 51.42 };

test('a search asks for a few cities in the language of the page', () => {
  const url = new URL(searchUrl('  Tehran ', 'fa-IR'));
  assert.equal(url.origin + url.pathname, 'https://geocoding-api.open-meteo.com/v1/search');
  assert.equal(url.searchParams.get('name'), 'Tehran');
  assert.equal(url.searchParams.get('language'), 'fa');
  assert.equal(url.searchParams.get('count'), '6');
});

test('the forecast is asked for in the chosen unit, in the time zone of the city', () => {
  const url = new URL(forecastUrl(TEHRAN, 'fahrenheit'));
  assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast');
  assert.equal(url.searchParams.get('latitude'), '35.69');
  assert.equal(url.searchParams.get('temperature_unit'), 'fahrenheit');
  assert.equal(url.searchParams.get('timezone'), 'auto');
  assert.equal(
    new URL(forecastUrl(TEHRAN, 'anything')).searchParams.get('temperature_unit'),
    'celsius',
  );
});

test('cities found keep where they are, without repeating a part', () => {
  const answer = {
    results: [
      {
        name: 'Tehran',
        admin1: 'Tehran Province',
        country: 'Iran',
        latitude: 35.69,
        longitude: 51.42,
      },
      { name: 'Berlin', admin1: 'Berlin', country: 'Germany', latitude: 52.5, longitude: 13.4 },
      { name: 'Broken', latitude: 'north' },
      null,
    ],
  };
  assert.deepEqual(citiesFrom(answer), [
    { name: 'Tehran', region: 'Tehran Province, Iran', latitude: 35.69, longitude: 51.42 },
    { name: 'Berlin', region: 'Berlin, Germany', latitude: 52.5, longitude: 13.4 },
  ]);
  assert.equal(
    citiesFrom({ results: [answer.results[0]] }, '، ')[0]?.region,
    'Tehran Province، Iran',
  );
  // The service leaves out "results" when nothing matches.
  assert.deepEqual(citiesFrom({ generationtime_ms: 0.4 }), []);
  assert.deepEqual(citiesFrom(null), []);
});

test('a stored city is checked before it is used', () => {
  assert.deepEqual(asCity(TEHRAN), TEHRAN);
  for (const damaged of [
    null,
    'Tehran',
    {},
    { name: '', latitude: 1, longitude: 1 },
    { ...TEHRAN, latitude: NaN },
  ])
    assert.equal(asCity(damaged), null);
  assert.equal(asCity({ ...TEHRAN, region: 3 })?.region, '');
});

test('the forecast answer becomes now and the next four days, from tomorrow', () => {
  const answer = {
    current: { temperature_2m: 7.1, weather_code: 2, is_day: 0 },
    daily: {
      time: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'],
      weather_code: [3, 45, 1, 0, 61],
      temperature_2m_max: [9, 8, 10, 12, 7],
      temperature_2m_min: [1, 0, 2, 3, null],
    },
  };
  const weather = weatherFrom(answer);
  assert.equal(weather?.temperature, 7.1);
  assert.equal(weather?.day, false);
  assert.deepEqual(
    weather?.days.map((day) => day.date),
    ['2026-12-23', '2026-12-24', '2026-12-25'],
    'today is left out, and so is a day with a missing value',
  );
  assert.equal(weatherFrom({ error: true, reason: 'Latitude must be in range' }), null);
  assert.equal(weatherFrom({ current: { temperature_2m: 'warm', weather_code: 1 } }), null);
});

test('each code has a condition, at night the sun is a moon, and a new code reads as cloudy', () => {
  assert.deepEqual(conditionOf(0), { text: 'clear', shape: 'sun' });
  assert.deepEqual(conditionOf(0, false), { text: 'clear', shape: 'moon' });
  assert.deepEqual(conditionOf(65), { text: 'heavyRain', shape: 'rain' });
  assert.deepEqual(conditionOf(99), { text: 'thunderstormHail', shape: 'storm' });
  assert.deepEqual(conditionOf(42), { text: 'overcast', shape: 'cloud' });
});

test('stored weather is fresh for 30 minutes, and only for the same city and unit', () => {
  const now = Date.UTC(2026, 11, 22, 12);
  const key = cacheKey(TEHRAN, 'celsius');
  const cached = asCached({
    key,
    at: now - 10 * 60_000,
    weather: { temperature: 7, code: 2, day: true, days: [] },
  });
  assert.ok(isFresh(cached, key, now));
  assert.ok(!isFresh(cached, cacheKey(TEHRAN, 'fahrenheit'), now));
  assert.ok(!isFresh(cached, key, now - 10 * 60_000 + FRESH_FOR + 1));
  assert.ok(
    !isFresh(asCached({ key, at: now + 60_000, weather: cached?.weather }), key, now),
    'a clock that went back',
  );
  assert.equal(asCached({ key, at: now }), null);
  assert.equal(asCached('weather'), null);
});
