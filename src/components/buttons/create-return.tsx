import { Button, Popconfirm, Tooltip } from "antd";
import { RedoOutlined } from "@ant-design/icons";
import {
  useCreate,
  useGetIdentity,
  useNavigation,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import { isRpcEnabled } from "../../services/flags";
import { repairCreateReturn } from "../../services/business";
import { toServiceError } from "../../services/errors";
import {
  effectiveWarrantyStatus,
  isWarrantyClaimable,
} from "../../lib/warranty";
import { useTxInvalidation } from "../../hooks/useTxInvalidation";

type WarrantyReturnRecord = {
  id: string | number;
  status?: string | null;
  end_date?: string | null;
  claim_count?: number | null;
  customer_id?: string | null;
  repair_orders?: {
    readable_id?: string | null;
    model_id?: number | null;
    imei_sn?: string | null;
  } | null;
};

type Props = {
  record: WarrantyReturnRecord;
};

export const CreateReturnButton = ({ record }: Props) => {
  const translate = useTranslate();
  const { open } = useNotification();
  const {
    mutate,
    mutation: { isPending },
  } = useCreate();
  const { show } = useNavigation();
  const { afterRepairReturn } = useTxInvalidation();

  const { data: userData } = useGetIdentity();

  const claimable = isWarrantyClaimable(record);
  const state = effectiveWarrantyStatus(record);

  // 处理返修逻辑
  const handleCreateReturn = async () => {
    if (isRpcEnabled("repair")) {
      try {
        const result = await repairCreateReturn({
          warrantyId: String(record.id),
          problemDescription: translate("warranty.text.description", {
            count: (record.claim_count || 0) + 1,
            id: record.repair_orders?.readable_id,
          }),
        });
        open?.({
          type: "success",
          message: translate("warranty.message.success"),
        });
        await afterRepairReturn();
        show("repair_orders", result.document?.id as string);
      } catch (error) {
        open?.({
          type: "error",
          message: translate(toServiceError(error).translationKey),
        });
      }
      return;
    }

    // legacy 路径：仍由服务端状态机/占用函数兜底，前端只做提示
    if (state === "claimed") {
      open?.({
        type: "error",
        message: translate("warranty.message.warning"),
      });
      return;
    }
    if (!claimable) {
      open?.({ type: "error", message: translate("errors.invalid_state") });
      return;
    }

    // 2. 构造新维修单的数据
    mutate(
      {
        resource: "repair_orders",
        values: {
          customer_id: record.customer_id, // 关联同一个客户
          technician_id: userData?.id,

          // 复用设备信息
          model_id: record.repair_orders?.model_id,
          imei_sn: record.repair_orders?.imei_sn,

          // 初始状态
          status: "approved",

          // 自动备注
          problem_description: translate("warranty.text.description", {
            count: (record.claim_count || 0) + 1,
            id: record.repair_orders?.readable_id,
          }),
          total_price: 0,
          warranty_id: record.id,
        },
      },
      {
        onSuccess: (data) => {
          open?.({
            type: "success",
            message: translate("warranty.message.success"),
          });

          // 3. 创建成功后，跳转到新单的详情页
          show("repair_orders", data.data.id as string);
        },
        onError: (error) => {
          open?.({
            type: "error",
            message: translate("warranty.message.error", {
              message: error.message,
            }),
          });
        },
      },
    );
  };

  const disabledReason =
    state === "claimed"
      ? translate("warranty.status.claimed")
      : translate("warranty.status.expired");

  return (
    <Popconfirm
      title={translate("warranty.confirm.title")}
      description={translate("warranty.confirm.description", {
        count: record.claim_count || 0,
      })}
      onConfirm={handleCreateReturn}
      okText={translate("warranty.confirm.okText")}
      cancelText={translate("warranty.confirm.cancelText")}
      disabled={!claimable}
    >
      <Tooltip title={claimable ? undefined : disabledReason}>
        <Button
          icon={<RedoOutlined />}
          size="small"
          loading={isPending}
          disabled={!claimable}
          data-testid="warranty-return"
        >
          {translate("warranty.confirm.confirmText")}
        </Button>
      </Tooltip>
    </Popconfirm>
  );
};
