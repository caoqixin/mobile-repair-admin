import { useState } from "react";
import { Button, Popconfirm } from "antd";
import { UndoOutlined } from "@ant-design/icons";
import { useNotification, useTranslate } from "@refinedev/core";
import { componentSetActive } from "../../services/business";
import { toServiceError } from "../../services/errors";

type Props = {
  record: { id?: string | number; name?: string | null };
  onActivated?: () => void;
};

/**
 * 恢复停用的配件（7.8）：管理员专用，走 `api_component_set_active`。
 *
 * 停用是为了在有历史引用时也能“下架”配件：历史单据保留，列表与报价默认隐藏。
 */
export const ComponentActivateButton = ({ record, onActivated }: Props) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const [loading, setLoading] = useState(false);

  const handleActivate = async () => {
    setLoading(true);
    try {
      await componentSetActive({ id: String(record.id), active: true });
      open?.({
        type: "success",
        message: translate("inventory_components.message.activated"),
      });
      onActivated?.();
    } catch (error) {
      open?.({
        type: "error",
        message: translate(toServiceError(error).translationKey),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Popconfirm
      title={translate("inventory_components.message.activate_confirm")}
      onConfirm={handleActivate}
      okText={translate("buttons.confirm")}
      cancelText={translate("buttons.cancel")}
    >
      <Button
        size="small"
        loading={loading}
        data-testid="component-activate"
        aria-label={translate("inventory_components.message.activated")}
      >
        <UndoOutlined />
      </Button>
    </Popconfirm>
  );
};
