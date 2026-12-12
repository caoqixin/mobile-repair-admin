import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Checkbox,
  Col,
  Descriptions,
  Empty,
  Row,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
  Upload,
} from "antd";
import {
  DownloadOutlined,
  InboxOutlined,
  ReloadOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import { useTranslate } from "@refinedev/core";
import type { UploadProps } from "antd";
import {
  PageShell,
  SectionCard,
  ErrorState,
} from "../../components/ui";
import { useNotification } from "@refinedev/core";
import {
  backupCatalog,
  backupExport,
  backupRestore,
  type BackupTableInfo,
} from "../../services/backup";
import { toServiceError } from "../../services/errors";
import {
  backupFileName,
  parseBackupPayload,
  restoreReportTotals,
  summarizeBackup,
  totalRows,
  type BackupPayload,
  type RestoreReport,
} from "../../lib/backup";

/** 只导出业务单据（不含主数据），主数据由服务端自动补齐。 */
const DOCUMENT_TABLES = [
  "repair_orders",
  "repair_order_parts",
  "warranties",
  "sales_orders",
  "sales_order_items",
  "purchase_orders",
  "purchase_order_items",
  "stock_entries",
  "stock_entry_items",
  "transactions",
];

const downloadJson = (fileName: string, data: unknown): void => {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

/**
 * 系统设置 · 备份与恢复（第七阶段 7.6）。
 *
 * 全量备份 = 勾选全部表；按需备份 = 勾选指定表（客户/机型/分类等主数据会自动补齐）。
 * 恢复是**合并语义**：只插入缺失的行，已存在的主键跳过，绝不覆盖或删除现有数据。
 * 权限由路由守卫 + `api_backup_*`（admin-only）双重限制。
 */
export const SystemSettings = () => {
  const translate = useTranslate();
  const { open } = useNotification();
  const { modal } = App.useApp();

  const [catalog, setCatalog] = useState<BackupTableInfo[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);

  const [payload, setPayload] = useState<BackupPayload | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [report, setReport] = useState<RestoreReport | null>(null);

  const tableLabel = useCallback(
    (table: string) => translate(`backup.tables.${table}`, { defaultValue: table }),
    [translate],
  );

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const tables = await backupCatalog();
      setCatalog(tables);
      setSelected((current) => {
        // 默认全选（= 全量备份）
        if (current.length > 0) return current.filter((name) => tables.some((t) => t.table === name));
        return tables.map((t) => t.table);
      });
    } catch (error) {
      setCatalogError(translate(toServiceError(error).translationKey));
    } finally {
      setCatalogLoading(false);
    }
  }, [translate]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const summary = useMemo(
    () => (payload ? summarizeBackup(payload) : []),
    [payload],
  );

  const handleExport = async () => {
    if (selected.length === 0) return;
    setExporting(true);
    try {
      const data = await backupExport(selected);
      downloadJson(backupFileName(), data);
      open?.({
        type: "success",
        message: translate("backup.messages.exported"),
        description: translate("backup.messages.exportedDesc", {
          tables: Object.keys(data.tables).length,
          rows: totalRows(data),
        }),
      });
    } catch (error) {
      open?.({
        type: "error",
        message: translate("backup.messages.exportFailed"),
        description: translate(toServiceError(error).translationKey),
      });
    } finally {
      setExporting(false);
    }
  };

  const beforeUpload: UploadProps["beforeUpload"] = (file) => {
    setReport(null);
    setParseError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result ?? ""));
        const result = parseBackupPayload(parsed);
        if (!result.ok) {
          setPayload(null);
          setParseError(translate(result.error));
          return;
        }
        setPayload(result.payload);
      } catch {
        setPayload(null);
        setParseError(translate("backup.errors.invalidJson"));
      }
    };
    reader.onerror = () => {
      setPayload(null);
      setParseError(translate("backup.errors.readFailed"));
    };
    reader.readAsText(file);
    // 阻止上传到服务器：文件只在浏览器里解析
    return false;
  };

  const handleRestore = () => {
    if (!payload) return;
    modal.confirm({
      title: translate("backup.restore.confirmTitle"),
      content: translate("backup.restore.confirmBody", {
        tables: summary.length,
        rows: totalRows(payload),
      }),
      okText: translate("backup.restore.start"),
      cancelText: translate("buttons.cancel"),
      okButtonProps: { danger: true, "data-testid": "backup-restore-confirm" },
      onOk: async () => {
        setRestoring(true);
        try {
          const result = await backupRestore(payload);
          setReport(result as RestoreReport);
          const totals = restoreReportTotals(result as RestoreReport);
          open?.({
            type: totals.errors > 0 ? "error" : "success",
            message: translate("backup.messages.restored"),
            description: translate("backup.messages.restoredDesc", {
              inserted: totals.inserted,
              skipped: totals.skipped,
            }),
          });
          await loadCatalog();
        } catch (error) {
          open?.({
            type: "error",
            message: translate("backup.messages.restoreFailed"),
            description: translate(toServiceError(error).translationKey),
          });
        } finally {
          setRestoring(false);
        }
      },
    });
  };

  const referenceCount = catalog.filter((t) => t.is_reference).length;

  return (
    <PageShell
      title={translate("backup.title")}
      description={translate("backup.description")}
      extra={
        <Button
          icon={<ReloadOutlined />}
          onClick={() => void loadCatalog()}
          loading={catalogLoading}
        >
          {translate("backup.refresh")}
        </Button>
      }
    >
      <Tabs
        items={[
          {
            key: "backup",
            label: translate("backup.tabs.backup"),
            children: (
              <SectionCard
                title={translate("backup.scope.title")}
                extra={
                  <Space size={8} wrap>
                    <Button size="small" onClick={() => setSelected(catalog.map((t) => t.table))}>
                      {translate("backup.scope.selectAll")}
                    </Button>
                    <Button
                      size="small"
                      onClick={() =>
                        setSelected(catalog.filter((t) => DOCUMENT_TABLES.includes(t.table)).map((t) => t.table))
                      }
                    >
                      {translate("backup.scope.selectDocuments")}
                    </Button>
                    <Button size="small" onClick={() => setSelected([])}>
                      {translate("backup.scope.clear")}
                    </Button>
                  </Space>
                }
              >
                <Alert
                  type="info"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message={translate("backup.scope.hint")}
                />
                {catalogLoading ? (
                  <div style={{ padding: 24, textAlign: "center" }}>
                    <Spin />
                  </div>
                ) : catalogError ? (
                  <ErrorState
                    title={translate("backup.scope.loadFailed")}
                    description={catalogError}
                    onRetry={() => void loadCatalog()}
                  />
                ) : (
                  <>
                    <Checkbox.Group
                      value={selected}
                      onChange={(values) => setSelected(values.map(String))}
                      style={{ width: "100%" }}
                      data-testid="backup-table-list"
                    >
                      <Row gutter={[12, 8]}>
                        {catalog.map((info) => (
                          <Col xs={24} md={12} xl={8} key={info.table}>
                            <Checkbox value={info.table} style={{ width: "100%" }}>
                              <Space size={6} wrap>
                                <span>{tableLabel(info.table)}</span>
                                <Tag className="numeric">{info.rows}</Tag>
                                {info.is_reference && (
                                  <Tag color="blue">{translate("backup.scope.reference")}</Tag>
                                )}
                              </Space>
                            </Checkbox>
                          </Col>
                        ))}
                      </Row>
                    </Checkbox.Group>
                    <Typography.Text type="secondary" style={{ display: "block", marginTop: 12 }}>
                      {translate("backup.scope.selected", {
                        count: selected.length,
                        reference: referenceCount,
                      })}
                    </Typography.Text>
                    <div style={{ marginTop: 16 }}>
                      <Button
                        type="primary"
                        icon={<DownloadOutlined />}
                        loading={exporting}
                        disabled={selected.length === 0}
                        onClick={() => void handleExport()}
                        data-testid="backup-export"
                      >
                        {translate("backup.scope.export")}
                      </Button>
                    </div>
                  </>
                )}
              </SectionCard>
            ),
          },
          {
            key: "restore",
            label: translate("backup.tabs.restore"),
            children: (
              <SectionCard title={translate("backup.restore.title")}>
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message={translate("backup.restore.warning")}
                />
                <div data-testid="backup-upload">
                <Upload.Dragger
                  accept=".json,application/json"
                  maxCount={1}
                  showUploadList={false}
                  beforeUpload={beforeUpload}
                >
                  <p className="ant-upload-drag-icon">
                    <InboxOutlined />
                  </p>
                  <p className="ant-upload-text">{translate("backup.restore.dropHint")}</p>
                  <p className="ant-upload-hint">{translate("backup.restore.dropSubHint")}</p>
                </Upload.Dragger>
                </div>

                {parseError && (
                  <Alert
                    type="error"
                    showIcon
                    style={{ marginTop: 16 }}
                    message={translate("backup.restore.invalidFile")}
                    description={parseError}
                  />
                )}

                {payload && (
                  <div style={{ marginTop: 16 }}>
                    <Descriptions
                      size="small"
                      column={{ xs: 1, md: 3 }}
                      bordered
                      items={[
                        {
                          key: "created",
                          label: translate("backup.restore.createdAt"),
                          children: payload.created_at
                            ? new Date(payload.created_at).toLocaleString("it-IT")
                            : "—",
                        },
                        {
                          key: "tables",
                          label: translate("backup.restore.tableCount"),
                          children: summary.length,
                        },
                        {
                          key: "rows",
                          label: translate("backup.restore.rowCount"),
                          children: <span className="numeric">{totalRows(payload)}</span>,
                        },
                      ]}
                    />
                    <div style={{ marginTop: 12 }}>
                      <Space size={[6, 6]} wrap>
                        {summary.map((item) => (
                          <Tag key={item.table} className="numeric">
                            {tableLabel(item.table)}: {item.rows}
                          </Tag>
                        ))}
                      </Space>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <Button
                        type="primary"
                        danger
                        icon={<UploadOutlined />}
                        loading={restoring}
                        onClick={handleRestore}
                        data-testid="backup-restore"
                      >
                        {translate("backup.restore.start")}
                      </Button>
                    </div>
                  </div>
                )}

                {report && (
                  <div style={{ marginTop: 20 }}>
                    <Typography.Title level={5} style={{ marginTop: 0 }}>
                      {translate("backup.restore.reportTitle")}
                    </Typography.Title>
                    <Descriptions
                      size="small"
                      column={{ xs: 1, md: 4 }}
                      bordered
                      items={[
                        {
                          key: "inserted",
                          label: translate("backup.restore.inserted"),
                          children: (
                            <span className="numeric">{restoreReportTotals(report).inserted}</span>
                          ),
                        },
                        {
                          key: "skipped",
                          label: translate("backup.restore.skipped"),
                          children: (
                            <span className="numeric">{restoreReportTotals(report).skipped}</span>
                          ),
                        },
                        {
                          key: "patched",
                          label: translate("backup.restore.patched"),
                          children: (
                            <span className="numeric">{restoreReportTotals(report).patched}</span>
                          ),
                        },
                        {
                          key: "errors",
                          label: translate("backup.restore.errors"),
                          children: (
                            <span className="numeric">{restoreReportTotals(report).errors}</span>
                          ),
                        },
                      ]}
                    />
                    {(report.errors ?? []).length > 0 ? (
                      <Alert
                        style={{ marginTop: 12 }}
                        type="error"
                        showIcon
                        message={translate("backup.restore.errorList")}
                        description={
                          <ul style={{ margin: 0, paddingLeft: 18 }}>
                            {(report.errors ?? []).map((error, index) => (
                              <li key={`${error.table ?? "row"}-${index}`}>
                                {tableLabel(error.table ?? "")}: {error.code} — {error.message}
                              </li>
                            ))}
                          </ul>
                        }
                      />
                    ) : (
                      <Empty
                        style={{ marginTop: 12 }}
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={translate("backup.restore.noErrors")}
                      />
                    )}
                  </div>
                )}
              </SectionCard>
            ),
          },
        ]}
      />
    </PageShell>
  );
};
