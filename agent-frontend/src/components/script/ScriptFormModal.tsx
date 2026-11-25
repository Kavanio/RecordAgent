import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type {
  ScriptCharset,
  ScriptItem,
  ScriptShellType,
  ServerProfile,
  UpsertScriptInput,
} from '../../types/serverScript';
import { Button } from '../common/Button';
import { Drawer } from '../common/Drawer';
import { FormField } from '../common/FormField';
import { LeverSwitch } from '../common/LeverSwitch';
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
  { label: '自动识别', value: 'auto' },
  { label: 'Windows CMD', value: 'cmd' },
  { label: 'PowerShell', value: 'powershell' },
  { label: 'Unix Shell', value: 'sh' },
] as const;

const CHARSET_OPTIONS = [
  { label: '自动 (UTF-8 / GBK)', value: 'auto' },
  { label: 'UTF-8', value: 'UTF-8' },
  { label: 'GBK / GB18030', value: 'GBK' },
] as const;

/** 右侧极简脚本配置抽屉：仅默认展示核心必填项与免审批开关，低频运行参数折叠收起。 */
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
  const [advancedOpen, setAdvancedOpen] = useState(() => Boolean(
    editingScript && (
      editingScript.workingDir ||
      editingScript.shellType !== 'auto' ||
      editingScript.charset !== 'auto' ||
      editingScript.timeoutSeconds !== 300
    ),
  ));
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
    <Drawer
      open={open}
      title={editingScript ? '编辑脚本' : '配置脚本'}
      description={
        servers.length === 1 && selectedServer
          ? `${selectedServer.name} · ${formatServerOs(selectedServer.osType)}`
          : undefined
      }
      width={460}
      variant="minimal"
      onClose={() => { if (!saving) onClose(); }}
    >
      <form className={styles.layout} onSubmit={(e) => void handleSubmit(e)}>
        <div className={styles.fields}>
          {servers.length > 1 && (
            <FormField label="部署服务器" htmlFor="script-server-select" required>
              <Select
                id="script-server-select"
                options={servers.map((item) => ({
                  label: `${item.name} (${formatServerOs(item.osType)})`,
                  value: item.id,
                }))}
                value={serverId}
                fieldSize="md"
                fullWidth
                disabled={saving}
                onChange={(e) => setServerId(e.target.value)}
              />
            </FormField>
          )}

          <FormField label="名称" htmlFor="script-name-input" required>
            <TextInput
              id="script-name-input"
              value={name}
              disabled={saving}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：更新并重启项目"
            />
          </FormField>

          <FormField label="脚本路径" htmlFor="script-path-input" required>
            <TextInput
              id="script-path-input"
              value={scriptPath}
              disabled={saving}
              onChange={(e) => setScriptPath(e.target.value)}
              placeholder={
                isWin ? 'D:\\deploy\\update-project.bat' : '/opt/deploy/update-project.sh'
              }
            />
          </FormField>

          <FormField label="用途说明" htmlFor="script-desc-input">
            <TextInput
              id="script-desc-input"
              value={description}
              disabled={saving}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="可选，供对话中 Agent 按用途匹配"
            />
          </FormField>

          <div className={styles.switchRow}>
            <span className={styles.switchLabel}>Agent 免审批直接运行</span>
            <LeverSwitch
              checked={allowDirectAgent}
              disabled={saving}
              onChange={setAllowDirectAgent}
              label="Agent 免审批直接运行"
              showLabel={false}
            />
          </div>

          <div className={styles.advancedBlock}>
            <button
              type="button"
              className={styles.advancedToggle}
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((prev) => !prev)}
            >
              <ChevronRight
                size={14}
                aria-hidden="true"
                className={`${styles.chevron} ${advancedOpen ? styles.chevronOpen : ''}`}
              />
              <span>高级选项</span>
            </button>

            {advancedOpen && (
              <div className={styles.advancedFields}>
                <FormField label="工作目录" htmlFor="script-workdir-input">
                  <TextInput
                    id="script-workdir-input"
                    value={workingDir}
                    disabled={saving}
                    onChange={(e) => setWorkingDir(e.target.value)}
                    placeholder="默认取脚本所在目录"
                  />
                </FormField>

                <div className={styles.twoCols}>
                  <FormField label="解释器" htmlFor="script-shell-select">
                    <Select
                      id="script-shell-select"
                      options={SHELL_OPTIONS}
                      value={shellType}
                      fieldSize="md"
                      fullWidth
                      disabled={saving}
                      onChange={(e) => setShellType(e.target.value as ScriptShellType)}
                    />
                  </FormField>

                  <FormField label="输出编码" htmlFor="script-charset-select">
                    <Select
                      id="script-charset-select"
                      options={CHARSET_OPTIONS}
                      value={charset}
                      fieldSize="md"
                      fullWidth
                      disabled={saving}
                      onChange={(e) => setCharset(e.target.value as ScriptCharset)}
                    />
                  </FormField>
                </div>

                <FormField label="超时（秒）" htmlFor="script-timeout-input">
                  <TextInput
                    id="script-timeout-input"
                    type="number"
                    min={5}
                    max={3600}
                    value={timeoutSeconds}
                    disabled={saving}
                    onChange={(e) => setTimeoutSeconds(e.target.value)}
                  />
                </FormField>
              </div>
            )}
          </div>
        </div>

        <footer className={styles.footer}>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" variant="primary" disabled={!valid || saving}>
            {saving ? '保存中…' : editingScript ? '保存修改' : '添加脚本'}
          </Button>
        </footer>
      </form>
    </Drawer>
  );
}
