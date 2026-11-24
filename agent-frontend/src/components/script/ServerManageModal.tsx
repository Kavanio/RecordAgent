import { useState } from 'react';
import { Pencil, Plus, Server, Trash2 } from 'lucide-react';
import type {
  HostInfo,
  ServerOsType,
  ServerProfile,
  UpsertServerInput,
} from '../../types/serverScript';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { FormField } from '../common/FormField';
import { Modal } from '../common/Modal';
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
  { label: 'Windows 服务器（.bat / .cmd / .ps1）', value: 'windows' },
  { label: 'Linux 服务器（.sh / .bash）', value: 'linux' },
  { label: 'macOS 主机（.sh / .zsh）', value: 'macos' },
] as const;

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

  const cancelForm = () => {
    setEditingId(null);
  };

  const submitForm = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const payload: UpsertServerInput = {
        name: name.trim(),
        osType,
        defaultWorkDir: defaultWorkDir.trim(),
        description: description.trim(),
      };
      if (editingId === 'new') {
        await onCreate(payload);
      } else if (editingId) {
        await onUpdate(editingId, payload);
      }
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
    <Modal
      open={open}
      title="部署端服务器配置"
      width={560}
      centered
      busy={busy}
      busyLabel="正在保存服务器配置…"
      onClose={onClose}
      footer={
        <div className={styles.footer}>
          {editingId === null ? (
            <>
              <Button variant="outline" icon={<Plus size={14} />} onClick={startNew}>
                添加服务器环境
              </Button>
              <Button variant="primary" onClick={onClose}>
                完成
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={cancelForm}>
                取消编辑
              </Button>
              <Button variant="primary" disabled={!name.trim()} onClick={() => void submitForm()}>
                {editingId === 'new' ? '创建服务器' : '保存修改'}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className={styles.hostNote}>
        <Server size={15} className={styles.hostIcon} aria-hidden="true" />
        <span>
          当前已连接后端宿主机：<strong>{formatServerOs(host.hostOs)}</strong>（{host.osName} · {host.hostName}）
        </span>
      </div>

      {editingId === null ? (
        <div className={styles.serverList}>
          {servers.map((server) => {
            const isActive = server.id === activeServerId;
            return (
              <div key={server.id} className={`${styles.serverRow} ${isActive ? styles.serverRowActive : ''}`}>
                <div className={styles.serverMain}>
                  <div className={styles.serverTitleLine}>
                    <span className={styles.serverName}>{server.name}</span>
                    <Badge variant={isActive ? 'primary' : 'default'}>{formatServerOs(server.osType)}</Badge>
                    {server.matchesCurrentHost && <Badge variant="success">匹配当前后端</Badge>}
                  </div>
                  <p className={styles.serverMeta}>
                    {server.description || '未填写备注说明'} · 已登记 {server.scriptCount} 个脚本
                  </p>
                  {server.defaultWorkDir && (
                    <code className={styles.workDir}>{server.defaultWorkDir}</code>
                  )}
                </div>

                <div className={styles.rowActions}>
                  {!isActive && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void onSelectActive(server.id)}
                    >
                      切换使用
                    </Button>
                  )}
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={`编辑 ${server.name}`}
                    onClick={() => startEdit(server)}
                  >
                    <Pencil size={14} />
                  </button>
                  {servers.length > 1 && (
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.dangerBtn}`}
                      aria-label={`删除 ${server.name}`}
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
      ) : (
        <div className={styles.form}>
          <FormField label="部署服务器名称" htmlFor="server-profile-name" required>
            <TextInput
              id="server-profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：我的 Windows 部署服务器"
            />
          </FormField>

          <FormField
            label="目标操作系统"
            htmlFor="server-profile-os"
            hint="标识该服务器下脚本的运行环境（Windows 支持 .bat/.cmd/.ps1，macOS/Linux 支持 .sh）。"
          >
            <Select
              id="server-profile-os"
              options={OS_OPTIONS}
              value={osType}
              fieldSize="md"
              fullWidth
              onChange={(e) => setOsType(e.target.value as ServerOsType)}
            />
          </FormField>

          <FormField
            label="默认工作目录（可选）"
            htmlFor="server-profile-workdir"
            hint="留空时每个脚本默认在其文件所在目录执行。"
          >
            <TextInput
              id="server-profile-workdir"
              value={defaultWorkDir}
              onChange={(e) => setDefaultWorkDir(e.target.value)}
              placeholder={osType === 'windows' ? '例如 D:\\projects\\deploy' : '例如 /opt/deploy'}
            />
          </FormField>

          <FormField label="备注说明（可选）" htmlFor="server-profile-desc">
            <TextInput
              id="server-profile-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="例如：承载后端与项目自动化更新脚本"
            />
          </FormField>
        </div>
      )}
    </Modal>
  );
}
