const cities = {
  london: { name: "London", coords: [51.47, -0.4543] },
  houston: { name: "Houston", coords: [29.9902, -95.3368] },
  beijing: { name: "Beijing", coords: [40.0799, 116.6031] },
  aberdeen: { name: "Aberdeen", coords: [57.2019, -2.1978] },
  stavanger: { name: "Stavanger", coords: [58.8767, 5.6378] },
  bergen: { name: "Bergen", coords: [60.2934, 5.2181] },
  oslo: { name: "Oslo", coords: [60.1976, 11.1004] },
  paris: { name: "Paris", coords: [49.0097, 2.5479] },
  amsterdam: { name: "Amsterdam", coords: [52.3105, 4.7683] },
  pau: { name: "Pau", coords: [43.38, -0.4186] },
};

/*
  Route data structure:
  - Each route has a stable id, attendee count, and ordered city keys.
  - Multi-leg journeys are represented by more than two stops, e.g.
    ["houston", "paris", "pau"] becomes Houston -> Paris and Paris -> Pau.
  - The app derives markers, polylines, labels, and statistics from this list.
*/
const routes = [
  { id: "london-pau", people: 2, stops: ["london", "pau"] },
  { id: "houston-paris-pau", people: 1, stops: ["houston", "paris", "pau"] },
  { id: "beijing-paris-pau", people: 4, stops: ["beijing", "paris", "pau"] },
  { id: "aberdeen-paris-pau", people: 1, stops: ["aberdeen", "paris", "pau"] },
  { id: "stavanger-paris-pau", people: 1, stops: ["stavanger", "paris", "pau"] },
  { id: "bergen-paris-pau", people: 1, stops: ["bergen", "paris", "pau"] },
  { id: "oslo-amsterdam-pau", people: 1, stops: ["oslo", "amsterdam", "pau"] },
  { id: "paris-pau", people: 2, stops: ["paris", "pau"] },
];

const routeColor = "#0140dc";
const destinationKey = "pau";
const connectionKeys = new Set(["paris", "amsterdam"]);

const map = L.map("map", {
  zoomControl: true,
  scrollWheelZoom: true,
}).setView([47, 12], 4);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 18,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);

const allRoutePoints = [];

function toRadians(value) {
  return (value * Math.PI) / 180;
}

/*
  Haversine distance calculation:
  - The formula estimates great-circle distance between two latitude/longitude points.
  - A route distance is the sum of every consecutive leg in route.stops.
  - Total one-way distance multiplies each full route distance by its attendee count.
*/
function haversineKm(fromCoords, toCoords) {
  const earthRadiusKm = 6371;
  const [lat1, lon1] = fromCoords;
  const [lat2, lon2] = toCoords;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;

  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function routeDistanceKm(route) {
  return route.stops.slice(0, -1).reduce((total, cityKey, index) => {
    const nextCityKey = route.stops[index + 1];
    return total + haversineKm(cities[cityKey].coords, cities[nextCityKey].coords);
  }, 0);
}

function formatKm(value) {
  return `${Math.round(value).toLocaleString()} km`;
}

function formatPeople(count) {
  return `${count} ${count === 1 ? "person" : "people"}`;
}

function routeName(route) {
  return route.stops.map((cityKey) => cities[cityKey].name).join(" -> ");
}

function curvedLinePoints(fromCoords, toCoords, bend = 0.22, steps = 42) {
  const [lat1, lng1] = fromCoords;
  const [lat2, lng2] = toCoords;
  const midLat = (lat1 + lat2) / 2;
  const midLng = (lng1 + lng2) / 2;
  const dx = lng2 - lng1;
  const dy = lat2 - lat1;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const controlLat = midLat + dx * bend * Math.min(distance / 18, 1.8);
  const controlLng = midLng - dy * bend * Math.min(distance / 18, 1.8);
  const points = [];

  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const lat = (1 - t) ** 2 * lat1 + 2 * (1 - t) * t * controlLat + t ** 2 * lat2;
    const lng = (1 - t) ** 2 * lng1 + 2 * (1 - t) * t * controlLng + t ** 2 * lng2;
    points.push([lat, lng]);
  }

  return points;
}

function addRouteToMap(route) {
  const distance = routeDistanceKm(route);
  const tooltip = `${routeName(route)} | ${formatPeople(route.people)} | ${formatKm(distance)}`;

  route.stops.slice(0, -1).forEach((cityKey, index) => {
    const nextCityKey = route.stops[index + 1];
    const from = cities[cityKey].coords;
    const to = cities[nextCityKey].coords;
    const points = curvedLinePoints(from, to, index % 2 === 0 ? 0.24 : -0.18);

    allRoutePoints.push(from, to);

    L.polyline(points, {
      color: routeColor,
      weight: Math.max(3, Math.min(7, route.people + 2)),
      opacity: 0.82,
      lineCap: "round",
      lineJoin: "round",
    })
      .bindPopup(`<strong>${routeName(route)}</strong><br>${formatPeople(route.people)}<br>${formatKm(distance)} one-way per traveler`)
      .bindTooltip(tooltip, {
        className: "route-label",
        sticky: true,
      })
      .addTo(map);
  });
}

function markerIcon(cityKey, attendeeCount) {
  const isDestination = cityKey === destinationKey;
  const isConnection = connectionKeys.has(cityKey);
  const className =
    isDestination
      ? "city-marker city-marker--destination"
      : isConnection
        ? "city-marker city-marker--connection"
        : "city-marker city-marker--origin";
  const iconSize = isDestination ? [34, 46] : isConnection ? [16, 16] : [34, 34];
  const iconAnchor = isDestination ? [17, 46] : isConnection ? [8, 8] : [17, 17];
  const html = isDestination
    ? `<span class="${className}" aria-label="Pau meeting destination"></span>`
    : `<span class="${className}">${isConnection ? "" : attendeeCount || ""}</span>`;

  return L.divIcon({
    className: "",
    html,
    iconSize,
    iconAnchor,
  });
}

function addMarkersToMap(originCounts) {
  Object.entries(cities).forEach(([cityKey, city]) => {
    const isOrigin = originCounts.has(cityKey);
    const isConnection = connectionKeys.has(cityKey);
    const isDestination = cityKey === destinationKey;

    if (!isOrigin && !isConnection && !isDestination) return;

    const attendees = originCounts.get(cityKey) || 0;
    const label = isDestination
      ? "Meeting destination"
      : isConnection && !isOrigin
        ? "Connection airport"
        : `${formatPeople(attendees)} starting here`;

    L.marker(city.coords, { icon: markerIcon(cityKey, attendees), zIndexOffset: isDestination ? 1000 : 300 })
      .bindPopup(`<strong>${city.name}</strong><br>${label}`)
      .bindTooltip(`${city.name}: ${label}`, { direction: "top", offset: [0, -18] })
      .addTo(map);
  });
}

function buildStats() {
  const originCounts = new Map();
  let oneWayTotal = 0;

  const routeStats = routes.map((route) => {
    const originKey = route.stops[0];
    const distance = routeDistanceKm(route);
    const weightedDistance = distance * route.people;

    originCounts.set(originKey, (originCounts.get(originKey) || 0) + route.people);
    oneWayTotal += weightedDistance;

    return { route, distance, weightedDistance };
  });

  return { originCounts, routeStats, oneWayTotal, returnTotal: oneWayTotal * 2 };
}

function renderStats({ originCounts, routeStats, oneWayTotal, returnTotal }) {
  const totalAttendees = [...originCounts.values()].reduce((total, count) => total + count, 0);

  document.querySelector("#total-attendees").textContent = totalAttendees.toLocaleString();
  document.querySelector("#one-way-distance").textContent = formatKm(oneWayTotal);
  document.querySelector("#return-distance").textContent = formatKm(returnTotal);

  document.querySelector("#origin-breakdown").innerHTML = [...originCounts.entries()]
    .map(
      ([cityKey, count]) => `
        <article class="breakdown-item">
          <div class="item-row">
            <span class="item-title">${cities[cityKey].name}</span>
            <span class="item-meta">${formatPeople(count)}</span>
          </div>
        </article>
      `,
    )
    .join("");

  document.querySelector("#route-breakdown").innerHTML = routeStats
    .map(
      ({ route, distance, weightedDistance }) => `
        <article class="route-item">
          <div class="item-row">
            <span class="item-title">${cities[route.stops[0]].name}</span>
            <span class="item-meta">${formatPeople(route.people)}</span>
          </div>
          <div class="route-path">${routeName(route)}</div>
          <div class="item-distance">${formatKm(distance)} per traveler | ${formatKm(weightedDistance)} total one-way</div>
        </article>
      `,
    )
    .join("");
}

const stats = buildStats();

routes.forEach(addRouteToMap);
addMarkersToMap(stats.originCounts);
renderStats(stats);

map.fitBounds(L.latLngBounds(allRoutePoints), {
  padding: [32, 32],
});

requestAnimationFrame(() => {
  map.invalidateSize();
  map.fitBounds(L.latLngBounds(allRoutePoints), {
    padding: [32, 32],
  });
});
