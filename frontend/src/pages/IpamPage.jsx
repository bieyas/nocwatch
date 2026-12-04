import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Globe2, Plus, RefreshCw, Star } from 'lucide-react';
import { usePersistedState } from '../hooks/usePersistedState';
import { detectSubnetOverlaps } from '../utils/ipamUtils';
import { SubnetSidebarList } from '../components/ipam/SubnetSidebarList';
import { IpamSubnetDetail } from '../components/ipam/IpamSubnetDetail';
import { CarvePrefixModal, ReserveIpModal, SubnetFormModal } from '../components/ipam/IpamFormsModal';

export const IpamPage = ({
  nodes = [],
  activeTopo = null,
  onFocusDeviceOnTopology,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState({
    subnets: [],
    conflicts: [],
    stats: { totalSubnets: 0, totalIpsUsed: 0, totalConflicts: 0 },
  });

  const [favoriteCidrs, setFavoriteCidrs] = usePersistedState('noc_ipam_favorite_subnets', []);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [scopeActiveTopoOnly, setScopeActiveTopoOnly] = useState(false);
  const [selectedCidr, setSelectedCidr] = useState(null);

  const [subnetModalState, setSubnetModalState] = useState({ open: false, editing: null });
  const [reserveModalState, setReserveModalState] = useState({ open: false, initialIp: '' });
  const [carveModalState, setCarveModalState] = useState({ open: false, parentSubnet: null });

  const fetchIpam = useCallback(async (force = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(force ? '/api/ipam?refresh=1' : '/api/ipam');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Gagal memuat data IPAM');
      setSnapshot(json);
      if (json.subnets?.length > 0) {
        setSelectedCidr((prev) =>
          prev && json.subnets.some((s) => s.cidr === prev) ? prev : json.subnets[0].cidr
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchIpam(false);
  }, [fetchIpam]);

  const toggleFavorite = useCallback(
    (cidr) => {
      setFavoriteCidrs((prev) =>
        prev.includes(cidr) ? prev.filter((c) => c !== cidr) : [...prev, cidr]
      );
    },
    [setFavoriteCidrs]
  );

  const activeNodeIdSet = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);

  const conflictIpsSet = useMemo(
    () => new Set((snapshot.conflicts || []).map((c) => c.ip)),
    [snapshot.conflicts]
  );

  const overlappingCidrsSet = useMemo(
    () => detectSubnetOverlaps(snapshot.subnets || []),
    [snapshot.subnets]
  );

  const filteredSubnets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const favSet = new Set(favoriteCidrs);

    const list = (snapshot.subnets || []).filter((s) => {
      if (scopeActiveTopoOnly) {
        const hasTopoDev = (s.entries || []).some((e) => e.devNodeId && activeNodeIdSet.has(e.devNodeId));
        if (!hasTopoDev) return false;
      }

      if (categoryFilter === 'favorites' && !favSet.has(s.cidr)) return false;
      if (categoryFilter === 'conflicts') {
        const hasConflict = (s.entries || []).some((e) => conflictIpsSet.has(e.ip));
        if (!hasConflict && !overlappingCidrsSet.has(s.cidr)) return false;
      } else if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'favorites' &&
        s.category !== categoryFilter
      ) {
        return false;
      }

      if (!q) return true;
      if (
        s.cidr.toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.vrf || '').toLowerCase().includes(q) ||
        (s.site || '').toLowerCase().includes(q) ||
        (s.vlanId != null && `vlan ${s.vlanId}`.includes(q))
      ) {
        return true;
      }
      return (s.entries || []).some(
        (e) =>
          e.ip.toLowerCase().includes(q) ||
          (e.devName || '').toLowerCase().includes(q) ||
          (e.ifName || '').toLowerCase().includes(q) ||
          (e.label || '').toLowerCase().includes(q)
      );
    });

    // Pin favorite subnets to the top
    return [...list].sort((a, b) => {
      const favA = favSet.has(a.cidr) ? 0 : 1;
      const favB = favSet.has(b.cidr) ? 0 : 1;
      return favA - favB;
    });
  }, [
    snapshot.subnets,
    favoriteCidrs,
    searchTerm,
    categoryFilter,
    scopeActiveTopoOnly,
    activeNodeIdSet,
    conflictIpsSet,
    overlappingCidrsSet,
  ]);

  const activeSubnet = useMemo(
    () => filteredSubnets.find((s) => s.cidr === selectedCidr) || filteredSubnets[0] || null,
    [filteredSubnets, selectedCidr]
  );

  const handleDeleteSubnet = async (cidr) => {
    if (!window.confirm(`Hapus subnet manual ${cidr}?`)) return;
    try {
      await fetch('/api/ipam/subnets', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cidr }),
      });
      await fetchIpam(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRemoveAllocation = async (ip) => {
    try {
      await fetch(`/api/ipam/allocations/${encodeURIComponent(ip)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ remove: true }),
      });
      await fetchIpam(false);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-slate-950 overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 md:px-6 py-3.5 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <Globe2 size={20} className="text-cyan-400" />
            <span>IPAM &amp; Subnet Management</span>
          </h1>
          <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-0.5 flex-wrap">
            <span>{snapshot.stats?.totalSubnets || 0} Subnet</span>
            <span>• {snapshot.stats?.totalIpsUsed || 0} IP Terpakai</span>
            <span className="text-amber-300 flex items-center gap-1">
              <Star size={11} fill="currentColor" /> {favoriteCidrs.length} Favorit
            </span>
            {(snapshot.stats?.totalConflicts || 0) > 0 && (
              <span className="text-rose-400 font-semibold">
                • {snapshot.stats.totalConflicts} Konflik IP
              </span>
            )}
            {(snapshot.stats?.criticalSubnets || 0) > 0 && (
              <span className="text-amber-300 font-semibold">
                • {snapshot.stats.criticalSubnets} Blok Kritis (≥80%)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeTopo?.mode === 'custom' && (
            <button
              type="button"
              onClick={() => setScopeActiveTopoOnly((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ${
                scopeActiveTopoOnly
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              {scopeActiveTopoOnly ? `Filter: ${activeTopo.name}` : 'Semua Perangkat'}
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchIpam(true)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Sync LibreNMS</span>
          </button>
          <button
            type="button"
            onClick={() => setSubnetModalState({ open: true, editing: null })}
            className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus size={13} />
            <span>Tambah Subnet</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-3 px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
          {error}
        </div>
      )}

      {/* Split Pane */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <SubnetSidebarList
          subnets={filteredSubnets}
          selectedCidr={activeSubnet?.cidr || null}
          onSelectCidr={(cidr) => setSelectedCidr(cidr)}
          searchTerm={searchTerm}
          onChangeSearch={setSearchTerm}
          categoryFilter={categoryFilter}
          onChangeCategory={setCategoryFilter}
          favoriteCidrs={favoriteCidrs}
          onToggleFavorite={toggleFavorite}
          conflictIpsSet={conflictIpsSet}
          overlappingCidrsSet={overlappingCidrsSet}
        />

        <IpamSubnetDetail
          subnet={activeSubnet}
          searchTerm={searchTerm}
          isFavorite={Boolean(activeSubnet && favoriteCidrs.includes(activeSubnet.cidr))}
          onToggleFavorite={toggleFavorite}
          onSelectCidr={(cidr) => setSelectedCidr(cidr)}
          onEditSubnet={(sub) => setSubnetModalState({ open: true, editing: sub })}
          onDeleteSubnet={handleDeleteSubnet}
          onOpenReserveIp={(initialIp) => setReserveModalState({ open: true, initialIp })}
          onOpenCarvePrefix={(sub) => setCarveModalState({ open: true, parentSubnet: sub })}
          onRemoveAllocation={handleRemoveAllocation}
          onFocusDeviceOnTopology={(devNodeId) => {
            const target = nodes.find((n) => n.id === devNodeId);
            if (target) onFocusDeviceOnTopology?.(target);
          }}
          conflictIpsSet={conflictIpsSet}
          overlappingCidrsSet={overlappingCidrsSet}
        />
      </div>

      <SubnetFormModal
        isOpen={subnetModalState.open}
        editingSubnet={subnetModalState.editing}
        onClose={() => setSubnetModalState({ open: false, editing: null })}
        onSaved={async (savedCidr) => {
          await fetchIpam(false);
          if (savedCidr) setSelectedCidr(savedCidr);
        }}
      />

      <ReserveIpModal
        isOpen={reserveModalState.open}
        initialIp={reserveModalState.initialIp}
        cidr={activeSubnet?.cidr || ''}
        onClose={() => setReserveModalState({ open: false, initialIp: '' })}
        onSaved={() => fetchIpam(false)}
      />

      <CarvePrefixModal
        isOpen={carveModalState.open}
        parentSubnet={carveModalState.parentSubnet}
        allSubnets={snapshot.subnets || []}
        onClose={() => setCarveModalState({ open: false, parentSubnet: null })}
        onSaved={async (savedCidr) => {
          await fetchIpam(false);
          if (savedCidr) setSelectedCidr(savedCidr);
        }}
      />
    </div>
  );
};
