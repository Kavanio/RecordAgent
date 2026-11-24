import { useState } from 'react';
import type {
  ScriptCharset,
  ScriptItem,
  ScriptShellType,
  ServerProfile,
  UpsertScriptInput,
} from '../../types/serverScript';
import { Button } from '../common/Button';
import { FormField } from '../common/FormField';
import { LeverSwitch } from '../common/LeverSwitch';
import { Modal } from '../common/Modal';
import { Select } from '../common/Select';
import { TextInput } from '../common/TextInput';
import { formatServerOs } from './scriptPresentation';
import styles from './ScriptFormModal.module.css';

interface ScriptFormModalProps {
  open: boolean;
  servers: ServerProfile[];
  defaultServerId: string;
  editingScript?: ScriptItem | null;
  onClose: () => void;
  onSubmit: (input: UpsertScriptInput) => Promise<void>;
}

const SHELL_OPTIONS = [
  { label: '自动按脚本扩展名识别（推荐）', value: 'auto' },
  { label: 'Windows CMD (cmd.exe /c)', value: 'cmd' },
  { label: 'PowerShell (-File)', value: 'powershell' },
  { label: 'Unix Shell (sh / bash)', value: 'sh' },
] as const;

const CHARSET_OPTIONS = [
  { label: '自动识别（兼容 UTF-8 与中文 GBK 输出）', value: 'auto' },
  { label: 'UTF-8', value: 'UTF-8' },
  { label: 'GBK / GB18030（传统中文批处理）', value: 'GBK' },
] as const;

export function ScriptFormModal({
  open,
  servers,
  defaultServerId,
  editingScript,
  onClose,
  onSubmit,
}: ScriptFormModalProps) {
  const [serverId, setServerId] = useState(editingScript?.serverId || defaultServerId);
  const [name, setName] = useState(editingScript?.name || '');
  const [description, setDescription] = useState(editingScript?.description || '');
  const [scriptPath, setScriptPath] = useState(editingScript?.scriptPath || '');
  const [workingDir, setWorkingDir] = useState(editingScript?.workingDir || '');
  const [shellType, setShellType] = useState<ScriptShellType>(editingScript?.shellType || 'auto');
  const [charset, setCharset] = useState<ScriptCharset>(editingScript?.charset || 'auto');
  const [timeoutSeconds, setTimeoutSeconds] = useState(
    String(editingScript?.timeoutSeconds ?? 300),
  );
  const [allowDirectAgent, setAllowDirectAgent] = useState(
    editingScript?.allowDirectAgentExecution ?? false,
  );
  const [saving, setSaving] = useState(false);

  const selectedServer = servers.find((s) => s.id === serverId) ?? servers[0];
  const isWin = selectedServer?.osType === 'windows';
  const valid = Boolean(name.trim() && scriptPath.trim() && serverId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || saving) return;
    const parsedTimeout = Number.parseInt(timeoutSeconds, 10);
    setSaving(true);
    try {
      await onSubmit({
        serverId,
        name: name.trim(),
        description: description.trim(),
        scriptPath: scriptPath.trim(),
        workingDir: workingDir.trim(),
        shellType,
        charset,
        timeoutSeconds: Number.isFinite(parsedTimeout) ? parsedTimeout : 300,
        allowDirectAgentExecution: allowDirectAgent,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={editingScript ? '编辑可执行脚本' : '配置可执行脚本'}
      width={540}
      centered
      busy={saving}
      busyLabel="正在保存脚本配置…"
      onClose={onClose}
      footer={
        <div className={styles.footer}>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!valid || saving}
            onClick={(e) => void handleSubmit(e)}
          >
            {editingScript ? '保存修改' : '添加脚本'}
          </Button>
        </div>
      }
    >
      <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
        <FormField label="归属部署服务器" htmlFor="script-server-select" required>
          <Select
            id="script-server-select"
            options={servers.map((item) => ({
              label: `${item.name}（${formatServerOs(item.osType)}）`,
              value: item.id,
            }))}
            value={serverId}
            fieldSize="md"
            fullWidth
            onChange={(e) => setServerId(e.target.value)}
          />
        </FormField>

        <FormField
          label="脚本名称"
          htmlFor="script-name-input"
          required
          hint="方便在列表识别，同时供你在对话中让 Agent 按名称查找（如“更新项目的 bat 脚本”）。"
        >
          <TextInput
            id="script-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：更新并重启项目"
          />
        </FormField>

        <FormField
          label="脚本文件绝对路径"
          htmlFor="script-path-input"
          required
          hint="支持 .bat、.cmd、.ps1、.sh、.bash、.zsh 脚本文件。"
        >
          <TextInput
            id="script-path-input"
            value={scriptPath}
            onChange={(e) => setScriptPath(e.target.value)}
            placeholder={
              isWin ? '例如 D:\\deploy\\update-project.bat' : '例如 /opt/deploy/update-project.sh'
            }
          />
        </FormField>

        <FormField
          label="用途说明与触发词（可选）"
          htmlFor="script-desc-input"
          hint="写清脚本用途，Agent 在对话中检索脚本时会匹配此说明。"
        >
          <TextInput
            id="script-desc-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="例如：拉取最新代码、构建并重启服务"
          />
        </FormField>

        <div className={styles.twoCols}>
          <FormField label="工作目录（可选）" htmlFor="script-workdir-input">
            <TextInput
              id="script-workdir-input"
              value={workingDir}
              onChange={(e) => setWorkingDir(e.target.value)}
              placeholder="默认取脚本所在目录"
            />
          </FormField>

          <FormField label="超时上限（秒）" htmlFor="script-timeout-input">
            <TextInput
              id="script-timeout-input"
              type="number"
              min={5}
              max={3600}
              value={timeoutSeconds}
              onChange={(e) => setTimeoutSeconds(e.target.value)}
            />
          </FormField>
        </div>

        <div className={styles.twoCols}>
          <FormField label="执行解释器" htmlFor="script-shell-select">
            <Select
              id="script-shell-select"
              options={SHELL_OPTIONS}
              value={shellType}
              fieldSize="md"
              fullWidth
              onChange={(e) => setShellType(e.target.value as ScriptShellType)}
            />
          </FormField>

          <FormField label="输出日志编码" htmlFor="script-charset-select">
            <Select
              id="script-charset-select"
              options={CHARSET_OPTIONS}
              value={charset}
              fieldSize="md"
              fullWidth
              onChange={(e) => setCharset(e.target.value as ScriptCharset)}
            />
          </FormField>
        </div>

        <div className={styles.trustCard}>
          <div className={styles.trustCopy}>
            <span className={styles.trustTitle}>允许 Agent 直接运行（免审批）</span>
            <span className={styles.trustDesc}>
              开启后，你在对话中让 Agent 运行此脚本时可直接执行并实时输出日志；关闭时将遵循当前会话权限模式，默认弹出审批卡片确认。
            </span>
          </div>
          <LeverSwitch
            checked={allowDirectAgent}
            onChange={setAllowDirectAgent}
            label="允许 Agent 直接运行（免审批）"
            showLabel={false}
          />
        </div>
      </form>
    </Modal>
  );
}
