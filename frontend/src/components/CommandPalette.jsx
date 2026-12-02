import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  X,
  Router as RouterIcon,
  Network,
  Zap,
  Server,
  Cloud,
  Cable,
  Route,
  WifiOff,
  AlertTriangle,
  CornerDownLeft
} from 'lucide-react';

export const CommandPalette = ({
  isOpen,
  onClose,
  nodes = [],
  edges = [],
  vlans = [],
  onSelectNode,
  onSelectEdge,
  onSelectVlan,
  onOpenIpam
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [isOpen]);

  const nodeNameMap = useMemo(() => {
    const map = new Map();
    nodes.forEach((n) => {
      map.set(n.id, n.data?.sysName || n.data?.label || n.id);
    });
    return map;
  }, [nodes]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = [];

    // 1. Devices & Custom Nodes
    nodes.forEach((n) => {
      const name = n.data?.sysName || n.data?.label || n.id;
      const ip = n.data?.hostname || '';
      const hw = n.data?.hardware || '';
      const role = n.data?.deviceRole || (n.type === 'metroCloud' ? 'metro-e' : '');
      const provider = n.data?.provider || '';
      const ports = n.data?.ports || [];
      const matchingPort = q
        ? ports.find(
            (p) =>
              (p.ifName || '').toLowerCase().includes(q) ||
              (p.ifAlias || '').toLowerCase().includes(q)
          )
        : null;

      if (
        !q ||
        name.toLowerCase().includes(q) ||
        ip.toLowerCase().includes(q) ||
        hw.toLowerCase().includes(q) ||
        role.toLowerCase().includes(q) ||
        provider.toLowerCase().includes(q) ||
        Boolean(matchingPort)
      ) {
        items.push({
          kind: 'node',
          id: `node-${n.id}`,
          node: n,
          title: name,
          subtitle: matchingPort
            ? `${ip || provider} • Port cocok: ${matchingPort.ifName}${matchingPort.ifAlias ? ` (${matchingPort.ifAlias})` : ''}`
            : [ip, hw, provider].filter(Boolean).join(' • ') || n.type,
          status: n.type === 'deviceNode' ? n.data?.status : 'up',
          role
        });
      }
    });

    // 2. Physical & Manual Links (including Metro-E SID / Provider)
    edges
      .filter((e) => e.data?.isPhysicalLink !== false)
      .forEach((e) => {
        const srcName = nodeNameMap.get(e.source) || e.source;
        const tgtName = nodeNameMap.get(e.target) || e.target;
        const label = e.data?.label || '';
        const provider = e.data?.metroProvider || '';
        const cid = e.data?.circuitId || '';
        const srcPort = e.data?.sourceLabel || '';
        const tgtPort = e.data?.targetLabel || '';
        const haystack = `${srcName} ${tgtName} ${label} ${provider} ${cid} ${srcPort} ${tgtPort} ${e.data?.mediaType || ''}`.toLowerCase();

        if (!q || haystack.includes(q)) {
          items.push({
            kind: 'edge',
            id: `edge-${e.id}`,
            edge: e,
            title: label
              ? `${label} (${srcName} ↔ ${tgtName})`
              : `${srcName} ↔ ${tgtName}`,
            subtitle: [
              `${srcPort} ↔ ${tgtPort}`,
              provider ? `Metro-E: ${provider}` : null,
              cid ? `SID: ${cid}` : null
            ]
              .filter(Boolean)
              .join(' • '),
            healthStatus: e.data?.healthStatus || 'online',
            mediaType: e.data?.mediaType || 'copper'
          });
        }
      });

    // 3. VLANs
    if (q) {
      vlans.forEach((v) => {
        if (
          String(v.id).includes(q) ||
          (v.label || '').toLowerCase().includes(q)
        ) {
          items.push({
            kind: 'vlan',
            id: `vlan-${v.id}`,
            vlan: v,
            title: v.label || `VLAN ${v.id}`,
            subtitle: `Trace jalur VLAN pada ${v.deviceCount} perangkat`
          });
        }
      });
    }

    // 4. IPAM Quick Search when query looks like an IP / CIDR
    if (q && /^\d{1,3}\./.test(q) && onOpenIpam) {
      items.push({
        kind: 'ipam',
        id: `ipam-${q}`,
        query: query.trim(),
        title: `Cari di IPAM: "${query.trim()}"`,
        subtitle: 'Buka Manajemen IP & Subnet untuk melacak blok CIDR / pemilik IP'
      });
    }

    return items.slice(0, 20);
  }, [query, nodes, edges, vlans, nodeNameMap, onOpenIpam]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleSelectItem = (item) => {
    if (!item) return;
    if (item.kind === 'node') {
      onSelectNode?.(item.node);
    } else if (item.kind === 'edge') {
      onSelectEdge?.(item.edge);
    } else if (item.kind === 'vlan') {
      onSelectVlan?.(item.vlan.id);
    } else if (item.kind === 'ipam') {
      onOpenIpam?.(item.query);
    }
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length > 0 ? (prev - 1 + results.length) % results.length : 0
      );
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      handleSelectItem(results[activeIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-800 bg-slate-950/60">
          <Search size={16} className="text-cyan-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari router, CRS/switch, IP, port, VLAN, atau Metro-E (mis. Bilqis)..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-slate-500 hover:text-slate-300 p-0.5"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-[55vh] overflow-y-auto p-1.5 space-y-0.5">
          {results.length === 0 ? (
            <div className="py-10 text-center text-slate-500">
              Tidak ditemukan hasil untuk <span className="text-slate-300 font-semibold">"{query}"</span>
            </div>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectItem(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                    isActive
                      ? 'bg-cyan-500/15 border border-cyan-500/40'
                      : 'border border-transparent hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                      {item.kind === 'vlan' ? (
                        <Route size={14} className="text-purple-400" />
                      ) : item.kind === 'edge' ? (
                        item.healthStatus === 'offline' ? (
                          <WifiOff size={14} className="text-rose-400" />
                        ) : item.healthStatus === 'degraded' ? (
                          <AlertTriangle size={14} className="text-orange-400" />
                        ) : item.mediaType === 'metro-e' ? (
                          <Cloud size={14} className="text-sky-400" />
                        ) : (
                          <Cable size={14} className="text-cyan-400" />
                        )
                      ) : item.role === 'switch' ? (
                        <Network size={14} className="text-teal-300" />
                      ) : item.role === 'olt' ? (
                        <Zap size={14} className="text-amber-400" />
                      ) : item.role === 'metro-e' ? (
                        <Cloud size={14} className="text-sky-400" />
                      ) : item.role === 'server' ? (
                        <Server size={14} className="text-purple-400" />
                      ) : (
                        <RouterIcon size={14} className="text-blue-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-400 truncate font-mono">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.kind === 'node' && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                          item.status === 'down'
                            ? 'bg-rose-950 text-rose-300 border-rose-700'
                            : 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                        }`}
                      >
                        {item.status}
                      </span>
                    )}
                    {item.kind === 'edge' && item.healthStatus !== 'online' && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                          item.healthStatus === 'offline'
                            ? 'bg-rose-950 text-rose-300 border-rose-700'
                            : 'bg-amber-950 text-amber-300 border-amber-700'
                        }`}
                      >
                        {item.healthStatus === 'offline' ? 'PUTUS' : 'DEGRADASI'}
                      </span>
                    )}
                    {isActive && (
                      <CornerDownLeft size={12} className="text-cyan-400" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-3.5 py-2 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between text-[10px] text-slate-500">
          <span>↑↓ Navigasi • Enter Lompat ke Lokasi • Esc Tutup</span>
          <span className="font-mono">{results.length} hasil</span>
        </div>
      </div>
    </div>
  );
};
