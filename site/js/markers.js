// Flag markers + flower clusters. Markers are created once; filtering only swaps
// which markers the clusterer holds. `markerClusterer` is the global from the
// pinned UMD script in index.html.

export function createMarkerLayer({ map, AdvancedMarkerElement, config, onSelect, onHover, onHoverEnd }) {
  const renderer = {
    render: ({ count, position }) => {
      const container = document.createElement("div");
      container.className = "cluster-marker";
      const img = document.createElement("img");
      img.src = config.images.cluster;
      img.alt = "";
      const countElement = document.createElement("div");
      countElement.className = "count";
      countElement.textContent = String(count);
      container.append(img, countElement);
      return new AdvancedMarkerElement({ position, content: container, zIndex: 1000 + count });
    },
  };

  const clusterer = new markerClusterer.MarkerClusterer({
    map,
    markers: [],
    renderer,
    algorithm: new markerClusterer.SuperClusterAlgorithm({ radius: config.cluster.radius }),
  });

  const markerByUid = new Map();

  function ensureMarker(event) {
    let marker = markerByUid.get(event.uid);
    if (marker) return marker;

    const flagImg = document.createElement("img");
    flagImg.src = event.flagUrl;
    flagImg.className = "custom-flag-marker";
    flagImg.alt = "";
    flagImg.dataset.id = event.id; // used by tests to find a specific flag

    marker = new AdvancedMarkerElement({
      position: event.position,
      title: event.title,
      content: flagImg,
      gmpClickable: true,
    });
    marker.addEventListener("gmp-click", () => onSelect(event, marker));
    flagImg.addEventListener("mouseover", () => onHover?.(event, marker));
    flagImg.addEventListener("mouseout", () => onHoverEnd?.(event, marker));

    markerByUid.set(event.uid, marker);
    return marker;
  }

  return {
    /** Shows exactly these events on the map. */
    show(events) {
      const markers = events.map(ensureMarker);
      clusterer.clearMarkers(true);
      clusterer.addMarkers(markers);
    },
    get(uid) {
      return markerByUid.get(uid);
    },
  };
}
