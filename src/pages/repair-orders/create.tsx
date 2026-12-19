import { useEffect, useRef, useState } from "react";
import {
  useModalForm,
  useSelect,
  useStepsForm,
  SaveButton,
} from "@refinedev/antd";
import {
  useCan,
  useCreateMany,
  useGetIdentity,
  useNavigation,
  useNotification,
  useTranslate,
} from "@refinedev/core";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Steps,
  Typography,
  theme,
} from "antd";
import {
  CheckCircleOutlined,
  DollarOutlined,
  MobileOutlined,
  StepBackwardOutlined,
  StepForwardOutlined,
  UserOutlined,
} from "@ant-design/icons";
import type { ICustomer, IInventoryComponent } from "../../interface";
import { CREATE_REPAIR_STATUS_OPTIONS } from "../../constants";
import {
  buildRepairOrderCreatePayload,
  buildRepairOrderPartsPayload,
  normalizePartsInput,
  partsSubtotal,
  type RepairOrderFormValues,
  type RepairOrderPartInput,
} from "../../lib/repair-order";
import { isRpcEnabled } from "../../services/flags";
import { repairCreate } from "../../services/business";
import { toServiceError } from "../../services/errors";
import { useTranslatedOptions } from "../../hooks/useTranslatedOptions";
import { FormActions, PageHeader } from "../../components/ui";
import { useSaveNavigation } from "../../hooks/useSaveNavigation";
import {
  CustomerStep,
  DeviceStep,
  PriceStep,
  ReviewStep,
} from "./components/steps";
import {
  componentOptionLabel,
  componentSearchFilters,
} from "../../lib/component";

const { Text } = Typography;

/**
 * 维修建单（第六阶段 6.3 拆分）。
 *
 * 本文件只保留“编排”：步骤状态、选择器数据、快速建档弹窗、提交（RPC / legacy）。
 * 四个步骤的展示抽到 `./components/steps.tsx`，字段 name/id 与业务校验保持不变。
 *
 * 交互调整：
 * - 步骤条可点击回到已完成步骤；
 * - 底部操作条吸底，主按钮位置固定，减少长表单滚动后找不到按钮；
 * - 最后一步是只读复核，可直接跳到对应步骤修改。
 */
export const RepairOrderCreate = () => {
  const translate = useTranslate();
  const navigateAfterSave = useSaveNavigation();
  const { token } = theme.useToken();
  const { open } = useNotification();
  const { list } = useNavigation();
  const { data: userData } = useGetIdentity();
  const [newModelOption, setNewModelOption] = useState<{
    label: string;
    value: string;
  } | null>(null);
  const [newFaultOptions, setNewFaultOptions] = useState<
    Array<{ label: string; value: number }>
  >([]);
  const [newCustomerOption, setNewCustomerOption] = useState<{
    label: string;
    value: string;
  } | null>(null);

  const { data: canCreateModel } = useCan({
    resource: "device_models",
    action: "create",
  });
  const { data: canCreateFault } = useCan({
    resource: "faults",
    action: "create",
  });

  const partsRef = useRef<RepairOrderPartInput[]>([]);
  const { mutate: createParts } = useCreateMany();

  const { current, gotoStep, stepsProps, formProps, saveButtonProps, onFinish } =
    useStepsForm({
      resource: "repair_orders",
      redirect: "list",
      submit: async (values) => {
        const formValues = values as RepairOrderFormValues;
        const finalData = buildRepairOrderCreatePayload(formValues, userData?.id);
        const normalizedParts = normalizePartsInput(formValues.parts);
        partsRef.current = normalizedParts;

        if (isRpcEnabled("repair")) {
          try {
            await repairCreate({
              header: finalData,
              parts: normalizedParts,
            });
            open?.({
              type: "success",
              message: translate("repair_orders.message.created"),
            });
            navigateAfterSave("/repairs");
          } catch (error) {
            open?.({
              type: "error",
              message: translate(toServiceError(error).translationKey),
            });
          }
          return;
        }

        onFinish(finalData);
      },
      onMutationSuccess: (data) => {
        const orderId = data.data.id;
        if (orderId === undefined || orderId === null) return;
        const partsData = buildRepairOrderPartsPayload(
          String(orderId),
          partsRef.current,
        );
        if (partsData.length > 0) {
          createParts({ resource: "repair_order_parts", values: partsData });
        }
      },
    });

  const formInstance = formProps.form;
  const parts = Form.useWatch("parts", formInstance) as
    | RepairOrderPartInput[]
    | undefined;

  // legacy 路径保持原行为：配件变化时把总价重置为配件小计（RPC 模式保留人工报价）。
  useEffect(() => {
    if (isRpcEnabled("repair")) return;
    if (!parts) return;
    formInstance?.setFieldValue("total_price", partsSubtotal(parts));
  }, [parts, formInstance]);

  const { modalProps: createCustomerModalProps, formProps: createCustomerFormProps, show: showCustomerModal } =
    useModalForm({
      resource: "customers",
      action: "create",
      redirect: false,
      warnWhenUnsavedChanges: false,
      // 页面自己有更具体的提示（“客户创建成功并已选中”），关闭 refine 默认通知
      successNotification: false,
      errorNotification: false,
      onMutationSuccess: (data) => {
        const phone = String(data.data.phone ?? "");
        const name = String(data.data.full_name ?? "");
        formProps.form?.setFieldValue("customer_id", String(data.data.id));
        setNewCustomerOption({
          label: phone ? `${name}/${phone}` : name,
          value: String(data.data.id),
        });
        open?.({
          type: "success",
          message: translate("repair_orders.message.customer"),
        });
      },
    });

  const { modalProps: createModelModalProps, formProps: createModelFormProps, show: showModelModal } =
    useModalForm({
      resource: "models",
      action: "create",
      redirect: false,
      successNotification: false,
      errorNotification: false,
      onMutationSuccess: (data) => {
        const option = {
          label: String(data.data.name ?? ""),
          value: String(data.data.id),
        };
        setNewModelOption(option);
        formProps.form?.setFieldValue("model_id", option.value);
        open?.({ type: "success", message: translate("repair_orders.message.model") });
      },
    });

  const { modalProps: createFaultModalProps, formProps: createFaultFormProps, show: showFaultModal } =
    useModalForm({
      resource: "faults",
      action: "create",
      redirect: false,
      successNotification: false,
      errorNotification: false,
      onMutationSuccess: (data) => {
        const option = {
          label: String(data.data.name ?? ""),
          value: Number(data.data.id),
        };
        setNewFaultOptions((current) => [
          option,
          ...current.filter((item) => item.value !== option.value),
        ]);
        const selected =
          (formProps.form?.getFieldValue("problem_description") as
            | Array<{ label?: string; value?: number | string }>
            | undefined) ?? [];
        if (!selected.some((item) => Number(item.value) === option.value)) {
          formProps.form?.setFieldValue("problem_description", [
            ...selected,
            { label: option.label, value: option.value },
          ]);
        }
        open?.({ type: "success", message: translate("repair_orders.message.fault") });
      },
    });

  const { selectProps: customerSelectProps } = useSelect<ICustomer>({
    resource: "customers",
    optionLabel: (item) => `${item.full_name ?? ""}/${item.phone ?? ""}`,
    optionValue: (item) => String(item.id),
    onSearch: (value) => [
      {
        operator: "or",
        value: [
          { field: "full_name", operator: "contains", value },
          { field: "phone", operator: "contains", value },
        ],
      },
    ],
  });

  const { selectProps: modelSelectProps } = useSelect({
    resource: "models",
    optionLabel: "name",
    optionValue: "id",
    onSearch: (value) => [{ field: "name", operator: "contains", value }],
    queryOptions: { enabled: current === 1 },
    pagination: { mode: "off" },
  });

  const { selectProps: brandSelectProps } = useSelect({
    resource: "brands",
    optionLabel: "name",
    optionValue: "id",
    onSearch: (value) => [{ field: "name", operator: "contains", value }],
    queryOptions: { enabled: current === 1 },
  });

  const { selectProps: faultSelectProps } = useSelect({
    resource: "faults",
    optionLabel: "name",
    optionValue: "id",
    queryOptions: { enabled: current === 1 },
    pagination: { mode: "off" },
  });

  const { selectProps: componentSelectProps } = useSelect<IInventoryComponent>({
    resource: "inventory_components",
    optionLabel: (item) => componentOptionLabel(item),
    optionValue: (item) => String(item.id),
    onSearch: (value) =>
      componentSearchFilters(value).length > 0
        ? [{ operator: "or", value: componentSearchFilters(value) }]
        : [],
    filters: [{ field: "stock_quantity", operator: "gt", value: 0 }],
    pagination: { pageSize: 20 },
    queryOptions: { enabled: current === 2 },
  });

  const statusOptions = useTranslatedOptions(CREATE_REPAIR_STATUS_OPTIONS, translate);
  const values = (formInstance?.getFieldsValue(true) ?? {}) as Record<string, unknown>;

  const stepItems = [
    {
      title: translate("repair_orders.steps.customer"),
      icon: <UserOutlined />,
    },
    { title: translate("repair_orders.steps.device"), icon: <MobileOutlined /> },
    { title: translate("repair_orders.steps.price"), icon: <DollarOutlined /> },
    { title: translate("repair_orders.steps.check"), icon: <CheckCircleOutlined /> },
  ];

  const isLastStep = current === stepItems.length - 1;

  return (
    <div className="page-container">
      <PageHeader
        title={translate("repair_orders.titles.create")}
        description={translate("repair_orders.create.description")}
        extra={
          <Button onClick={() => list("repair_orders")} type="text">
            {translate("buttons.backList")}
          </Button>
        }
      />

      <Card variant="outlined">
        <Steps
          {...stepsProps}
          current={current}
          size="small"
          items={stepItems}
          responsive
          onChange={(step) => {
            // 只允许回到已经完成的步骤，避免跳过必填项
            if (step < current) gotoStep(step);
          }}
          style={{ marginBottom: 4 }}
        />
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
            {translate("repair_orders.create.stepHint", {
              current: current + 1,
              total: stepItems.length,
            })}
          </Text>
        </div>
        <Form {...formProps} layout="vertical" onFinish={formProps.onFinish}>
          {current === 0 && (
            <CustomerStep
              customerSelectProps={customerSelectProps}
              newCustomerOption={newCustomerOption}
              onCreateCustomer={() => showCustomerModal()}
            />
          )}
          {current === 1 && (
            <DeviceStep
              modelSelectProps={modelSelectProps}
              faultSelectProps={faultSelectProps}
              canCreateModel={canCreateModel?.can}
              canCreateFault={canCreateFault?.can}
              onCreateModel={() => showModelModal()}
              onCreateFault={() => showFaultModal()}
              newModelOption={newModelOption}
              newFaultOptions={newFaultOptions}
            />
          )}
          {current === 2 && (
            <PriceStep
              statusOptions={statusOptions}
              componentSelectProps={componentSelectProps}
              partsSubtotal={partsSubtotal(parts)}
            />
          )}
          {current === 3 && (
            <ReviewStep
              values={values}
              customerSelectProps={customerSelectProps}
              modelSelectProps={modelSelectProps}
              faultSelectProps={faultSelectProps}
              componentSelectProps={componentSelectProps}
              statusOptions={statusOptions}
              onEditStep={(step) => gotoStep(step)}
              newCustomerOption={newCustomerOption}
              newModelOption={newModelOption}
              newFaultOptions={newFaultOptions}
            />
          )}
        </Form>

        <FormActions
          note={translate("repair_orders.create.stepHint", {
            current: current + 1,
            total: stepItems.length,
          })}
        >
          {current > 0 && (
            <Button
              onClick={() => gotoStep(current - 1)}
              icon={<StepBackwardOutlined />}
            >
              {translate("buttons.previous")}
            </Button>
          )}
          <Button
            type="text"
            onClick={() => list("repair_orders")}
            style={{ marginInlineEnd: 4 }}
          >
            {translate("buttons.cancel")}
          </Button>
          {!isLastStep ? (
            <Button
              type="primary"
              data-testid="repair-next"
              onClick={() => gotoStep(current + 1)}
              icon={<StepForwardOutlined />}
              iconPosition="end"
            >
              {translate("buttons.next")}
            </Button>
          ) : (
            <SaveButton {...saveButtonProps} data-testid="repair-submit" />
          )}
        </FormActions>
      </Card>

      <Modal
        {...createCustomerModalProps}
        title={translate("repair_orders.customerModal.title")}
      >
        <Form {...createCustomerFormProps} name="quick-customer" layout="vertical">
          <Form.Item
            label={translate("repair_orders.customerModal.name")}
            name="full_name"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item label={translate("repair_orders.customerModal.phone")} name="phone">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        {...createModelModalProps}
        title={translate("repair_orders.modelModal.title")}
      >
        <Form {...createModelFormProps} name="quick-model" layout="vertical">
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                label={translate("repair_orders.modelModal.modelName")}
                name="name"
                rules={[{ required: true }]}
              >
                <Input
                  placeholder={translate("repair_orders.modelModal.modelPlaceholder")}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label={translate("repair_orders.modelModal.brandName")}
                name="brand_id"
                rules={[{ required: true }]}
              >
                <Select
                  {...brandSelectProps}
                  showSearch
                  optionFilterProp="label"
                  placeholder={translate("repair_orders.modelModal.brandPlaceholder")}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        {...createFaultModalProps}
        title={translate("repair_orders.faultModal.title")}
      >
        <Form {...createFaultFormProps} name="quick-fault" layout="vertical">
          <Form.Item
            label={translate("repair_orders.faultModal.name")}
            name="name"
            rules={[{ required: true }]}
          >
            <Input placeholder={translate("repair_orders.faultModal.namePlaceholder")} />
          </Form.Item>
          <Form.Item
            label={translate("repair_orders.faultModal.description")}
            name="description"
          >
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
