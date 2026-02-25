import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import './App.css';

function statusClass(s) {
  if (s === 'COMPLETED') return 'status-green';
  if (s === 'ONGOING') return 'status-yellow';
  if (s === 'STALLED') return 'status-red';
  return '';
}

export default function App() {
  const mapRef = useRef(null);
  const [projects, setProjects] = useState([]);

  useEffect(() => {
    const map = L.map(mapRef.current).setView([1.2921, 36.8219], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    fetch('/api/public/map')
      .then((r) => r.json())
      .then((json) => {
        if (!json.success) return;
        setProjects(json.features.map((f) => f.properties));
        json.features.forEach((f) => {
          const [lng, lat] = f.geometry.coordinates.map((v) => parseFloat(v));
          const props = f.properties;
          const marker = L.marker([lat, lng]).addTo(map);
          marker.bindPopup(
            `<strong>${props.name || '-'}</strong><br/>Status: <span class="status ${statusClass(
              props.status
            )}">${props.status || '-'}</span>`
          );
        });
      })
      .catch(() => {});
    return () => map.remove();
  }, []);

  return (
    <div className="page">
      <header className="header">
        <h1>Maji-Metric Dashboard</h1>
      </header>
      <div className="content">
        <div id="map" ref={mapRef} className="map" />
        <div className="panel">
          <div className="list">
            {projects.map((p, idx) => (
              <div key={idx} className="project">
                <div className="name">{p.name || '-'}</div>
                <div className={`status ${statusClass(p.status)}`}>Status: {p.status || '-'}</div>
                <div>Completion: {p.completion ?? '-'}%</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
