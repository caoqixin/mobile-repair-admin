import { useState } from "react";
import { Button, Popconfirm } from "antd";
import { DeleteOutlined } from "@ant-design/icons";
import { useNotification, useTranslate } from "@refinedev/core";
import { componentDelete } from "../../services/business";
import { toServiceError } from "../../services/errors";

type Props = {
  record: { id?: string | number; sku?: string | null };
  onDeleted?: () => void;
};

/**
 * 配件删除（A15 / 7.8）：走受控 RPC。
 *
 * - 没有任何历史引用 → 物理删除；
 * - 被维修/进货/入库引用 → 自动改为**停用**（历史保留，列表与报价默认隐藏）。
 */
export const ComponentDeleteButton = ({ record, onDeleted }: Props) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    setLoading(true);
    try {
      const envelope = await componentDelete({ id: String(record.id) });
      open?.({
        type: "success",
        message: envelope.document?.deactivated
          ? translate("inventory_components.message.deactivated")
          : translate("inventory_components.message.deleted"),
      });
      onDeleted?.();
    } catch (error) {
      const serviceError = toServiceError(error);
      open?.({
        type: "error",
        message:
          serviceError.code === "BS008"
            ? translate("inventory_components.message.delete_referenced")
            : translate(serviceError.translationKey),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Popconfirm
      title={translate("inventory_components.message.delete_confirm")}
      onConfirm={handleDelete}
      okText={translate("buttons.delete")}
      cancelText={translate("buttons.cancel")}
      okButtonProps={{ danger: true }}
    >
      <Button
        danger
        size="small"
        loading={loading}
        data-testid="component-delete"
        aria-label={translate("buttons.delete")}
      >
        <DeleteOutlined />
      </Button>
    </Popconfirm>
  );
};
