import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type {
  HostInfo,
  ServerOsType,
  ServerProfile,
  UpsertServerInput,
} from '../../types/serverScript';
import { Button } from '../common/Button';
import { Drawer } from '../common/Drawer';
import { FormField } from '../common/FormField';
import { Select } from '../common/Select';
import { TextInput } from '../common/TextInput';
import { formatServerOs } from './scriptPresentation';
import styles from './ServerManageModal.module.css';

interface ServerManageModalProps {
  open: boolean;
  host: HostInfo;
  servers: ServerProfile[];
  activeServerId: string;
  onClose: () => void;
  onCreate: (input: UpsertServerInput) => Promise<void>;
  onUpdate: (serverId: string, input: UpsertServerInput) => Promise<void>;
  onDelete: (serverId: string) => Promise<void>;
  onSelectActive: (serverId: string) => Promise<void>;
}

const OS_OPTIONS = [
  { label: 'Windows', value: 'windows' },
  { label: 'Linux', value: 'linux' },
  { label: 'macOS', value: 'macos' },
] as const;

/** 右侧极简部署服务器抽屉：统一无框平铺行与精简表单。 */
export function ServerManageModal({
  open,
  host,
  servers,
  activeServerId,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onSelectActive,
}: ServerManageModalProps) {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [osType, setOsType] = useState<ServerOsType>(host.hostOs);
  const [defaultWorkDir, setDefaultWorkDir] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const startNew = () => {
    setEditingId('new');
    setName('');
    setOsType(host.hostOs);
    setDefaultWorkDir('');
    setDescription('');
  };

  const startEdit = (server: ServerProfile) => {
    setEditingId(server.id);
    setName(server.name);
    setOsType(server.osType);
    setDefaultWorkDir(server.defaultWorkDir || '');
    setDescription(server.description || '');
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const payload: UpsertServerInput = {
        name: name.trim(),
        osType,
        defaultWorkDir: defaultWorkDir.trim(),
        description: description.trim(),
      };
      if (editingId === 'new') await onCreate(payload);
      else if (editingId) await onUpdate(editingId, payload);
      setEditingId(null);
    } finally {
      setBusy(false);
    }
  };

  const removeServer = async (serverId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDelete(serverId);
      if (editingId === serverId) setEditingId(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      title={editingId === 'new' ? '新增服务器' : editingId ? '编辑服务器' : '部署服务器'}
      description={`当前连接后端 · ${formatServerOs(host.hostOs)}`}
      width={460}
      variant="minimal"
      onClose={() => { if (!busy) onClose(); }}
    >
      {editingId === null ? (
        <div className={styles.layout}>
          <div className={styles.body}>
            <div className={styles.list}>
              {servers.map((server) => {
                const isActive = server.id === activeServerId;
                return (
                  <div key={server.id} className={styles.row}>
                    <div className={styles.rowMain}>
                      <div className={styles.rowHead}>
                        <span className={styles.name}>{server.name}</span>
                        <span className={styles.tag}>{formatServerOs(server.osType)}</span>
                        {server.matchesCurrentHost && (
                          <span className={styles.matchTag}>当前主机</span>
                        )}
                      </div>
                      <span className={styles.meta}>
                        {server.scriptCount} 个脚本
                        {server.description ? ` · ${server.description}` : ''}
                      </span>
                    </div>

                    <div className={styles.rowActions}>
                      {!isActive && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void onSelectActive(server.id)}
                        >
                          切换
                        </Button>
                      )}
                      <button
                        type="button"
                        className={styles.iconBtn}
                        aria-label={`编辑 ${server.name}`}
                        disabled={busy}
                        onClick={() => startEdit(server)}
                      >
                        <Pencil size={14} />
                      </button>
                      {servers.length > 1 && (
                        <button
                          type="button"
                          className={`${styles.iconBtn} ${styles.dangerBtn}`}
                          aria-label={`删除 ${server.name}`}
                          disabled={busy}
                          onClick={() => void removeServer(server.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <footer className={styles.footer}>
            <Button variant="outline" icon={<Plus size={14} />} onClick={startNew}>
              添加服务器
            </Button>
            <Button variant="primary" onClick={onClose}>
              完成
            </Button>
          </footer>
        </div>
      ) : (
        <form className={styles.layout} onSubmit={(e) => void submitForm(e)}>
          <div className={styles.formBody}>
            <FormField label="名称" htmlFor="server-profile-name" required>
              <TextInput
                id="server-profile-name"
                value={name}
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：Windows 部署服务器"
              />
            </FormField>

            <FormField label="系统" htmlFor="server-profile-os">
              <Select
                id="server-profile-os"
                options={OS_OPTIONS}
                value={osType}
                fieldSize="md"
                fullWidth
                disabled={busy}
                onChange={(e) => setOsType(e.target.value as ServerOsType)}
              />
            </FormField>

            <FormField label="默认工作目录" htmlFor="server-profile-workdir">
              <TextInput
                id="server-profile-workdir"
                value={defaultWorkDir}
                disabled={busy}
                onChange={(e) => setDefaultWorkDir(e.target.value)}
                placeholder={osType === 'windows' ? '可选，如 D:\\deploy' : '可选，如 /opt/deploy'}
              />
            </FormField>

            <FormField label="备注" htmlFor="server-profile-desc">
              <TextInput
                id="server-profile-desc"
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="可选"
              />
            </FormField>
          </div>

          <footer className={styles.footer}>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditingId(null)}>
              返回
            </Button>
            <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
              {busy ? '保存中…' : editingId === 'new' ? '创建' : '保存'}
            </Button>
          </footer>
        </form>
      )}
    </Drawer>
  );
}
