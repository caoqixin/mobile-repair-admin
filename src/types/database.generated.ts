export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "api_requests": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"operation": string,"request_hash": string,"request_key": string,"response": Json | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"operation": string,"request_hash": string,"request_key": string,"response"?: Json | null,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"operation"?: string,"request_hash"?: string,"request_key"?: string,"response"?: Json | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"brands": {
                  Row: {
                    "id": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"name": string
                  }
                  Update: {
                    "id"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "created_at": string | null,"id": number,"name": string,"type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"id"?: number,"name": string,"type"?: string | null
                  }
                  Update: {
                    "created_at"?: string | null,"id"?: number,"name"?: string,"type"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"component_compatibility": {
                  Row: {
                    "component_id": string | null,"id": number,"model_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "component_id"?: string | null,"id"?: number,"model_id"?: number | null
                  }
                  Update: {
                    "component_id"?: string | null,"id"?: number,"model_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "component_compatibility_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "inventory_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "component_compatibility_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["component_id"]
    },{
      foreignKeyName: "component_compatibility_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "component_compatibility_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["model_id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "created_at": string | null,"email": string | null,"full_name": string,"id": string,"notes": string | null,"phone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"notes"?: string | null,"phone"?: string | null
                  }
                  Update: {
                    "created_at"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"notes"?: string | null,"phone"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"document_events": {
                  Row: {
                    "actor": string | null,"created_at": string,"detail": Json | null,"entity": string,"entity_id": string | null,"event": string,"from_state": string | null,"id": number,"request_key": string | null,"to_state": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "actor"?: string | null,"created_at"?: string,"detail"?: Json | null,"entity": string,"entity_id"?: string | null,"event": string,"from_state"?: string | null,"id"?: number,"request_key"?: string | null,"to_state"?: string | null
                  }
                  Update: {
                    "actor"?: string | null,"created_at"?: string,"detail"?: Json | null,"entity"?: string,"entity_id"?: string | null,"event"?: string,"from_state"?: string | null,"id"?: number,"request_key"?: string | null,"to_state"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"faults": {
                  Row: {
                    "description": string | null,"id": number,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string | null,"id"?: number,"name": string
                  }
                  Update: {
                    "description"?: string | null,"id"?: number,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"inventory_components": {
                  Row: {
                    "category_id": number | null,"cost_price": number | null,"created_at": string | null,"deactivated_at": string | null,"id": string,"is_active": boolean,"name": string,"partner_repair_price": number | null,"quality": Database["public"]['Enums']["part_quality"] | null,"sku": string | null,"stock_quantity": number | null,"suggested_repair_price": number | null,"supplier_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: number | null,"cost_price"?: number | null,"created_at"?: string | null,"deactivated_at"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"partner_repair_price"?: number | null,"quality"?: Database["public"]['Enums']["part_quality"] | null,"sku"?: string | null,"stock_quantity"?: number | null,"suggested_repair_price"?: number | null,"supplier_id"?: string | null
                  }
                  Update: {
                    "category_id"?: number | null,"cost_price"?: number | null,"created_at"?: string | null,"deactivated_at"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"partner_repair_price"?: number | null,"quality"?: Database["public"]['Enums']["part_quality"] | null,"sku"?: string | null,"stock_quantity"?: number | null,"suggested_repair_price"?: number | null,"supplier_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_components_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inventory_components_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"inventory_items": {
                  Row: {
                    "category_id": number | null,"cost_price": number | null,"created_at": string | null,"id": string,"name": string,"retail_price": number | null,"sku": string | null,"stock_quantity": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id"?: number | null,"cost_price"?: number | null,"created_at"?: string | null,"id"?: string,"name": string,"retail_price"?: number | null,"sku"?: string | null,"stock_quantity"?: number | null
                  }
                  Update: {
                    "category_id"?: number | null,"cost_price"?: number | null,"created_at"?: string | null,"id"?: string,"name"?: string,"retail_price"?: number | null,"sku"?: string | null,"stock_quantity"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "inventory_items_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"models": {
                  Row: {
                    "brand_id": number | null,"code": string | null,"created_at": string | null,"id": number,"is_tablet": boolean | null,"name": string,"release_year": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_id"?: number | null,"code"?: string | null,"created_at"?: string | null,"id"?: number,"is_tablet"?: boolean | null,"name": string,"release_year"?: number | null
                  }
                  Update: {
                    "brand_id"?: number | null,"code"?: string | null,"created_at"?: string | null,"id"?: number,"is_tablet"?: boolean | null,"name"?: string,"release_year"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "models_brand_id_fkey"
      columns: ["brand_id"]
isOneToOne: false
      referencedRelation: "brands"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "models_brand_id_fkey"
      columns: ["brand_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["brand_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string | null,"email": string | null,"full_name": string | null,"id": string,"role": Database["public"]['Enums']["user_role"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"id": string,"role"?: Database["public"]['Enums']["user_role"] | null
                  }
                  Update: {
                    "created_at"?: string | null,"email"?: string | null,"full_name"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["user_role"] | null
                  }
                  Relationships: [
                    
                  ]
                },"purchase_order_items": {
                  Row: {
                    "component_id": string | null,"id": string,"item_id": string | null,"product_name": string | null,"purchase_order_id": string | null,"quantity": number | null,"unit_cost": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "component_id"?: string | null,"id"?: string,"item_id"?: string | null,"product_name"?: string | null,"purchase_order_id"?: string | null,"quantity"?: number | null,"unit_cost"?: number | null
                  }
                  Update: {
                    "component_id"?: string | null,"id"?: string,"item_id"?: string | null,"product_name"?: string | null,"purchase_order_id"?: string | null,"quantity"?: number | null,"unit_cost"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_order_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "inventory_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_order_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["component_id"]
    },{
      foreignKeyName: "purchase_order_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inventory_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
      columns: ["purchase_order_id"]
isOneToOne: false
      referencedRelation: "purchase_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"purchase_orders": {
                  Row: {
                    "created_at": string | null,"created_by": string | null,"expected_arrival_date": string | null,"id": string,"readable_id": string | null,"received_at": string | null,"received_by": string | null,"status": Database["public"]['Enums']["po_status"] | null,"supplier_id": string | null,"total_estimated_cost": number | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"created_by"?: string | null,"expected_arrival_date"?: string | null,"id"?: string,"readable_id"?: string | null,"received_at"?: string | null,"received_by"?: string | null,"status"?: Database["public"]['Enums']["po_status"] | null,"supplier_id"?: string | null,"total_estimated_cost"?: number | null,"version"?: number
                  }
                  Update: {
                    "created_at"?: string | null,"created_by"?: string | null,"expected_arrival_date"?: string | null,"id"?: string,"readable_id"?: string | null,"received_at"?: string | null,"received_by"?: string | null,"status"?: Database["public"]['Enums']["po_status"] | null,"supplier_id"?: string | null,"total_estimated_cost"?: number | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_orders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_orders_received_by_fkey"
      columns: ["received_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_orders_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"repair_order_parts": {
                  Row: {
                    "component_id": string | null,"cost_price": number | null,"id": string,"quantity": number | null,"repair_order_id": string | null,"unit_price": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "component_id"?: string | null,"cost_price"?: number | null,"id"?: string,"quantity"?: number | null,"repair_order_id"?: string | null,"unit_price"?: number | null
                  }
                  Update: {
                    "component_id"?: string | null,"cost_price"?: number | null,"id"?: string,"quantity"?: number | null,"repair_order_id"?: string | null,"unit_price"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "repair_order_parts_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "inventory_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_order_parts_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["component_id"]
    },{
      foreignKeyName: "repair_order_parts_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "repair_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_order_parts_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_order_parts_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_order_margins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_order_parts_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["return_order_id"]
    }
                  ]
                },"repair_orders": {
                  Row: {
                    "additional_notes": string | null,"cancelled_at": string | null,"completed_at": string | null,"completion_count": number,"created_at": string | null,"customer_id": string,"delivered_at": string | null,"deposit": number | null,"id": string,"imei_sn": string | null,"model_id": number,"parts_subtotal": number | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"problem_description": string | null,"readable_id": string | null,"search_text": string | null,"status": Database["public"]['Enums']["order_status"] | null,"technician_id": string | null,"total_price": number | null,"version": number,"warranty_duration_days": number | null,"warranty_id": string | null,"repair_orders_search_text": string | null
                  }
                  ComputedFields: "repair_orders_search_text"
                  Insert: {
                    "additional_notes"?: string | null,"cancelled_at"?: string | null,"completed_at"?: string | null,"completion_count"?: number,"created_at"?: string | null,"customer_id": string,"delivered_at"?: string | null,"deposit"?: number | null,"id"?: string,"imei_sn"?: string | null,"model_id": number,"parts_subtotal"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"problem_description"?: string | null,"readable_id"?: string | null,"search_text"?: string | null,"status"?: Database["public"]['Enums']["order_status"] | null,"technician_id"?: string | null,"total_price"?: number | null,"version"?: number,"warranty_duration_days"?: number | null,"warranty_id"?: string | null
                  }
                  Update: {
                    "additional_notes"?: string | null,"cancelled_at"?: string | null,"completed_at"?: string | null,"completion_count"?: number,"created_at"?: string | null,"customer_id"?: string,"delivered_at"?: string | null,"deposit"?: number | null,"id"?: string,"imei_sn"?: string | null,"model_id"?: number,"parts_subtotal"?: number | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"problem_description"?: string | null,"readable_id"?: string | null,"search_text"?: string | null,"status"?: Database["public"]['Enums']["order_status"] | null,"technician_id"?: string | null,"total_price"?: number | null,"version"?: number,"warranty_duration_days"?: number | null,"warranty_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "repair_orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_orders_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "models"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_orders_model_id_fkey"
      columns: ["model_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["model_id"]
    },{
      foreignKeyName: "repair_orders_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "repair_orders_warranty_id_fkey"
      columns: ["warranty_id"]
isOneToOne: false
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["warranty_id"]
    },{
      foreignKeyName: "repair_orders_warranty_id_fkey"
      columns: ["warranty_id"]
isOneToOne: false
      referencedRelation: "warranties"
      referencedColumns: ["id"]
    }
                  ]
                },"sales_order_items": {
                  Row: {
                    "cost_price": number | null,"id": string,"item_id": string | null,"quantity": number | null,"sales_order_id": string | null,"unit_price": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_price"?: number | null,"id"?: string,"item_id"?: string | null,"quantity"?: number | null,"sales_order_id"?: string | null,"unit_price"?: number | null
                  }
                  Update: {
                    "cost_price"?: number | null,"id"?: string,"item_id"?: string | null,"quantity"?: number | null,"sales_order_id"?: string | null,"unit_price"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_order_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inventory_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_order_items_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "sales_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sales_order_items_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "v_retail_order_margins"
      referencedColumns: ["id"]
    }
                  ]
                },"sales_orders": {
                  Row: {
                    "created_at": string | null,"id": string,"payment_method": Database["public"]['Enums']["payment_method"] | null,"readable_id": string | null,"seller_id": string | null,"total_amount": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"id"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"readable_id"?: string | null,"seller_id"?: string | null,"total_amount"?: number | null
                  }
                  Update: {
                    "created_at"?: string | null,"id"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"readable_id"?: string | null,"seller_id"?: string | null,"total_amount"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sales_orders_seller_id_fkey"
      columns: ["seller_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_entries": {
                  Row: {
                    "apply_to_stock": boolean,"created_at": string | null,"created_by": string | null,"event_key": string | null,"id": string,"note": string | null,"reason_code": string | null,"reference_number": string | null,"source_id": string | null,"source_kind": string | null,"type": Database["public"]['Enums']["stock_entry_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "apply_to_stock"?: boolean,"created_at"?: string | null,"created_by"?: string | null,"event_key"?: string | null,"id"?: string,"note"?: string | null,"reason_code"?: string | null,"reference_number"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type": Database["public"]['Enums']["stock_entry_type"]
                  }
                  Update: {
                    "apply_to_stock"?: boolean,"created_at"?: string | null,"created_by"?: string | null,"event_key"?: string | null,"id"?: string,"note"?: string | null,"reason_code"?: string | null,"reference_number"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["stock_entry_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_entry_items": {
                  Row: {
                    "component_id": string | null,"cost_price": number | null,"entry_id": string | null,"id": string,"item_id": string | null,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "component_id"?: string | null,"cost_price"?: number | null,"entry_id"?: string | null,"id"?: string,"item_id"?: string | null,"quantity": number
                  }
                  Update: {
                    "component_id"?: string | null,"cost_price"?: number | null,"entry_id"?: string | null,"id"?: string,"item_id"?: string | null,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_entry_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "inventory_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_entry_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["component_id"]
    },{
      foreignKeyName: "stock_entry_items_entry_id_fkey"
      columns: ["entry_id"]
isOneToOne: false
      referencedRelation: "stock_entries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_entry_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inventory_items"
      referencedColumns: ["id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "created_at": string | null,"description": string | null,"id": string,"name": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"description"?: string | null,"id"?: string,"name": string,"website"?: string | null
                  }
                  Update: {
                    "created_at"?: string | null,"description"?: string | null,"id"?: string,"name"?: string,"website"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"transactions": {
                  Row: {
                    "amount": number,"category": string | null,"category_key": string | null,"created_at": string | null,"created_by": string | null,"description": string | null,"event_key": string | null,"id": string,"payment_method": Database["public"]['Enums']["payment_method"] | null,"repair_order_id": string | null,"reversal_of": string | null,"sales_order_id": string | null,"source_id": string | null,"source_kind": string | null,"type": Database["public"]['Enums']["transaction_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"category"?: string | null,"category_key"?: string | null,"created_at"?: string | null,"created_by"?: string | null,"description"?: string | null,"event_key"?: string | null,"id"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"repair_order_id"?: string | null,"reversal_of"?: string | null,"sales_order_id"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type": Database["public"]['Enums']["transaction_type"]
                  }
                  Update: {
                    "amount"?: number,"category"?: string | null,"category_key"?: string | null,"created_at"?: string | null,"created_by"?: string | null,"description"?: string | null,"event_key"?: string | null,"id"?: string,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"repair_order_id"?: string | null,"reversal_of"?: string | null,"sales_order_id"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "repair_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_order_margins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["return_order_id"]
    },{
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "v_finance_ledger"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "sales_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "v_retail_order_margins"
      referencedColumns: ["id"]
    }
                  ]
                },"warranties": {
                  Row: {
                    "claim_count": number | null,"claimed_at": string | null,"coverage_details": string | null,"created_at": string | null,"customer_id": string | null,"duration_days": number | null,"end_date": string | null,"id": string,"last_claim_date": string | null,"readable_id": string | null,"repair_order_id": string | null,"start_date": string | null,"status": Database["public"]['Enums']["warranty_status"] | null,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claim_count"?: number | null,"claimed_at"?: string | null,"coverage_details"?: string | null,"created_at"?: string | null,"customer_id"?: string | null,"duration_days"?: number | null,"end_date"?: never,"id"?: string,"last_claim_date"?: string | null,"readable_id"?: string | null,"repair_order_id"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["warranty_status"] | null,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "claim_count"?: number | null,"claimed_at"?: string | null,"coverage_details"?: string | null,"created_at"?: string | null,"customer_id"?: string | null,"duration_days"?: number | null,"end_date"?: never,"id"?: string,"last_claim_date"?: string | null,"readable_id"?: string | null,"repair_order_id"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["warranty_status"] | null,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "warranties_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: true
      referencedRelation: "repair_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: true
      referencedRelation: "v_repair_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: true
      referencedRelation: "v_repair_order_margins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: true
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["return_order_id"]
    }
                  ]
                }
          }
          Views: {
            "dashboard_category_stats": {
                  Row: {
                    "category": string | null,"category_key": string | null,"entry_count": number | null,"total_amount": number | null,"type": Database["public"]['Enums']["transaction_type"]
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_fault_stats": {
                  Row: {
                    "fault_name": string | null,"models_breakdown": Json | null,"repair_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_financial_summary": {
                  Row: {
                    "month_expense": number | null,"month_income": number | null,"year_expense": number | null,"year_income": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_inventory_summary": {
                  Row: {
                    "category": string | null,"sku_count": number | null,"total_quantity": number | null,"total_value": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_monthly_stats": {
                  Row: {
                    "cancelled_count": number | null,"delivered_count": number | null,"manual_revenue": number | null,"month": number | null,"month_str": string | null,"net_amount": number | null,"repair_count": number | null,"repair_revenue": number | null,"retail_revenue": number | null,"total_expense": number | null,"total_revenue": number | null,"year": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_status_stats": {
                  Row: {
                    "count": number | null,"status": Database["public"]['Enums']["order_status"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_top_models": {
                  Row: {
                    "model_name": string,"repair_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"dashboard_yearly_stats": {
                  Row: {
                    "cancelled_count": number | null,"delivered_count": number | null,"manual_revenue": number | null,"net_amount": number | null,"repair_count": number | null,"repair_revenue": number | null,"retail_revenue": number | null,"total_expense": number | null,"total_revenue": number | null,"year": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"partner_inventory_view": {
                  Row: {
                    "brand_id": number | null,"brand_name": string | null,"category_id": number | null,"category_name": string | null,"component_id": string,"component_name": string,"in_stock": boolean | null,"model_id": number | null,"model_name": string | null,"price": number | null,"quality": Database["public"]['Enums']["part_quality"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inventory_components_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                },"pg_all_foreign_keys": {
                  Row: {
                    "fk_columns": (unknown)[] | null,"fk_constraint_name": unknown,"fk_schema_name": unknown,"fk_table_name": unknown,"fk_table_oid": unknown,"is_deferrable": boolean | null,"is_deferred": boolean | null,"match_type": string | null,"on_delete": string | null,"on_update": string | null,"pk_columns": (unknown)[] | null,"pk_constraint_name": unknown,"pk_index_name": unknown,"pk_schema_name": unknown,"pk_table_name": unknown,"pk_table_oid": unknown
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"tap_funky": {
                  Row: {
                    "args": string | null,"is_definer": boolean | null,"is_strict": boolean | null,"is_visible": boolean | null,"kind": unknown,"langoid": unknown,"name": unknown,"oid": unknown,"owner": unknown,"returns": string | null,"returns_set": boolean | null,"schema": unknown,"volatility": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_business_overview": {
                  Row: {
                    "business_date": string | null,"inventory_value": number | null,"month_income": number | null,"pending_pickup_amount": number | null,"pending_pickup_count": number | null,"unknown_cost_parts": number | null,"unknown_cost_sales": number | null,"year_delivered_count": number | null,"year_expense": number | null,"year_income": number | null,"year_manual_income": number | null,"year_repair_count": number | null,"year_repair_income": number | null,"year_retail_income": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_document_income": {
                  Row: {
                    "amount": number,"created_at": string | null,"event_key": string | null,"reversal_of": string | null,"source_id": string | null,"source_kind": string | null,"type": Database["public"]['Enums']["transaction_type"]
                  }
                  ComputedFields: never
                  Insert: {
                           "amount"?: number | null,"created_at"?: string | null,"event_key"?: string | null,"reversal_of"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null
                         }
                        Update: {
                           "amount"?: number | null,"created_at"?: string | null,"event_key"?: string | null,"reversal_of"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "v_finance_ledger"
      referencedColumns: ["id"]
    }
                  ]
                },"v_document_ledger": {
                  Row: {
                    "apply_to_stock": boolean,"component_id": string | null,"cost_price": number | null,"event_key": string | null,"item_id": string | null,"quantity": number,"reference_number": string | null,"source_id": string | null,"source_kind": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "stock_entry_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "inventory_components"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_entry_items_component_id_fkey"
      columns: ["component_id"]
isOneToOne: false
      referencedRelation: "partner_inventory_view"
      referencedColumns: ["component_id"]
    },{
      foreignKeyName: "stock_entry_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inventory_items"
      referencedColumns: ["id"]
    }
                  ]
                },"v_finance_ledger": {
                  Row: {
                    "amount": number,"business_date": string | null,"category_key": string | null,"created_at": string | null,"created_by": string | null,"event_key": string | null,"id": string,"is_reversal": boolean | null,"legacy_category": string | null,"payment_method": Database["public"]['Enums']["payment_method"] | null,"repair_order_id": string | null,"reversal_of": string | null,"sales_order_id": string | null,"source_id": string | null,"source_kind": string | null,"type": Database["public"]['Enums']["transaction_type"]
                  }
                  ComputedFields: never
                  Insert: {
                           "amount"?: number | null,"business_date"?: never,"category_key"?: never,"created_at"?: string | null,"created_by"?: string | null,"event_key"?: string | null,"id"?: string | null,"is_reversal"?: never,"legacy_category"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"repair_order_id"?: string | null,"reversal_of"?: string | null,"sales_order_id"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null
                         }
                        Update: {
                           "amount"?: number | null,"business_date"?: never,"category_key"?: never,"created_at"?: string | null,"created_by"?: string | null,"event_key"?: string | null,"id"?: string | null,"is_reversal"?: never,"legacy_category"?: string | null,"payment_method"?: Database["public"]['Enums']["payment_method"] | null,"repair_order_id"?: string | null,"reversal_of"?: string | null,"sales_order_id"?: string | null,"source_id"?: string | null,"source_kind"?: string | null,"type"?: Database["public"]['Enums']["transaction_type"] | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "transactions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "repair_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_repair_order_margins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_repair_order_id_fkey"
      columns: ["repair_order_id"]
isOneToOne: false
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["return_order_id"]
    },{
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_reversal_of_fkey"
      columns: ["reversal_of"]
isOneToOne: false
      referencedRelation: "v_finance_ledger"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "sales_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_sales_order_id_fkey"
      columns: ["sales_order_id"]
isOneToOne: false
      referencedRelation: "v_retail_order_margins"
      referencedColumns: ["id"]
    }
                  ]
                },"v_finance_monthly": {
                  Row: {
                    "expense": number | null,"income": number | null,"manual_income": number | null,"month_start": string | null,"repair_income": number | null,"retail_income": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_finance_yearly": {
                  Row: {
                    "expense": number | null,"income": number | null,"manual_income": number | null,"repair_income": number | null,"retail_income": number | null,"year_start": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_reconciliation_issues": {
                  Row: {
                    "detail": string | null,"issue": string | null,"kind": string | null,"ref": string | null,"value": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_repair_bookings": {
                  Row: {
                    "business_date": string | null,"completed_date": string | null,"delivered_date": string | null,"id": string,"is_warranty_return": boolean | null,"month_start": string | null,"readable_id": string | null,"status": Database["public"]['Enums']["order_status"] | null,"total_price": number | null,"year_start": string | null
                  }
                  ComputedFields: never
                  Insert: {
                           "business_date"?: never,"completed_date"?: never,"delivered_date"?: never,"id"?: string | null,"is_warranty_return"?: never,"month_start"?: never,"readable_id"?: string | null,"status"?: Database["public"]['Enums']["order_status"] | null,"total_price"?: number | null,"year_start"?: never
                         }
                        Update: {
                           "business_date"?: never,"completed_date"?: never,"delivered_date"?: never,"id"?: string | null,"is_warranty_return"?: never,"month_start"?: never,"readable_id"?: string | null,"status"?: Database["public"]['Enums']["order_status"] | null,"total_price"?: number | null,"year_start"?: never
                         }
                        Relationships: [
                    
                  ]
                },"v_repair_monthly_bookings": {
                  Row: {
                    "cancelled_count": number | null,"delivered_count": number | null,"month_start": string | null,"pending_pickup_count": number | null,"repair_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_repair_order_margins": {
                  Row: {
                    "business_date": string | null,"gross_margin": number | null,"id": string,"parts_cost": number | null,"readable_id": string | null,"status": Database["public"]['Enums']["order_status"] | null,"total_price": number | null,"unknown_parts": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_repair_yearly_bookings": {
                  Row: {
                    "cancelled_count": number | null,"delivered_count": number | null,"repair_count": number | null,"year_start": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_retail_order_margins": {
                  Row: {
                    "business_date": string | null,"cost": number | null,"gross_margin": number | null,"id": string,"readable_id": string | null,"revenue": number | null,"unknown_items": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_stock_ledger_balance": {
                  Row: {
                    "diff": number | null,"id": string | null,"kind": string | null,"ledger_qty": number | null,"name": string | null,"sku": string | null,"stock_quantity": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_warranty_claim_chain": {
                  Row: {
                    "claim_count": number | null,"effective_status": string | null,"end_date": string | null,"last_claim_date": string | null,"original_order_id": string | null,"return_created_at": string | null,"return_delivered_at": string | null,"return_order_id": string | null,"return_readable_id": string | null,"return_status": Database["public"]['Enums']["order_status"] | null,"start_date": string | null,"status": Database["public"]['Enums']["warranty_status"] | null,"void_reason": string | null,"voided_at": string | null,"warranty_id": string,"warranty_readable_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["original_order_id"]
isOneToOne: true
      referencedRelation: "repair_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["original_order_id"]
isOneToOne: true
      referencedRelation: "v_repair_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["original_order_id"]
isOneToOne: true
      referencedRelation: "v_repair_order_margins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warranties_repair_order_id_fkey"
      columns: ["original_order_id"]
isOneToOne: true
      referencedRelation: "v_warranty_claim_chain"
      referencedColumns: ["return_order_id"]
    }
                  ]
                }
          }
          Functions: {
            "_cleanup":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"_contract_on":
{ Args: { "": string }; Returns: unknown
                           },
"_currtest":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"_db_privs":
{ Args: Record<PropertyKey, never>; Returns: (unknown)[]
                           },
"_extensions":
{ Args: Record<PropertyKey, never>; Returns: unknown[]
                           },
"_get":
{ Args: { "": string }; Returns: number
                           },
"_get_latest":
{ Args: { "": string }; Returns: (number)[]
                           },
"_get_note":
{ Args: { "": string }; Returns: string
                           },
"_is_verbose":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"_prokind":
{ Args: { "p_oid": unknown }; Returns: unknown
                           },
"_query":
{ Args: { "": string }; Returns: string
                           },
"_refine_vol":
{ Args: { "": string }; Returns: string
                           },
"_retval":
{ Args: { "": string }; Returns: string
                           },
"_table_privs":
{ Args: Record<PropertyKey, never>; Returns: (unknown)[]
                           },
"_temptypes":
{ Args: { "": string }; Returns: string
                           },
"_todo":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"api_backup_catalog":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"api_backup_export":
{ Args: { "p_tables": (string)[] }; Returns: Json
                           },
"api_backup_restore":
{ Args: { "p_payload": Json,"p_request_key": string }; Returns: Json
                           },
"api_component_delete":
{ Args: { "p_id": string,"p_request_key": string }; Returns: Json
                           },
"api_component_save":
{ Args: { "p_header": Json,"p_id": string,"p_model_ids": (number)[],"p_request_key": string }; Returns: Json
                           },
"api_component_set_active":
{ Args: { "p_active": boolean,"p_id": string,"p_request_key": string }; Returns: Json
                           },
"api_document_void":
{ Args: { "p_entity": string,"p_id": string,"p_reason": string,"p_request_key": string }; Returns: Json
                           },
"api_opening_balance_register":
{ Args: { "p_entries": Json,"p_request_key": string }; Returns: Json
                           },
"api_purchase_order":
{ Args: { "p_expected_version": number,"p_id": string,"p_request_key": string }; Returns: Json
                           },
"api_purchase_receive":
{ Args: { "p_expected_version": number,"p_id": string,"p_request_key": string }; Returns: Json
                           },
"api_purchase_save":
{ Args: { "p_expected_version": number,"p_header": Json,"p_id": string,"p_lines": Json,"p_request_key": string }; Returns: Json
                           },
"api_repair_create":
{ Args: { "p_header": Json,"p_parts": Json,"p_request_key": string }; Returns: Json
                           },
"api_repair_create_return":
{ Args: { "p_problem_description"?: string,"p_request_key": string,"p_warranty_id": string }; Returns: Json
                           },
"api_repair_save":
{ Args: { "p_expected_version": number,"p_header": Json,"p_id": string,"p_parts": Json,"p_request_key": string,"p_to_status"?: string }; Returns: Json
                           },
"api_repair_transition":
{ Args: { "p_expected_version": number,"p_id": string,"p_payment_method"?: Database["public"]['Enums']["payment_method"],"p_reason"?: string,"p_request_key": string,"p_to_status": string }; Returns: Json
                           },
"api_sales_checkout":
{ Args: { "p_lines": Json,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_request_key": string }; Returns: Json
                           },
"api_stock_adjust":
{ Args: { "p_entries": Json,"p_request_key": string }; Returns: Json
                           },
"api_transaction_create":
{ Args: { "p_amount": number,"p_category": string,"p_description"?: string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_request_key": string,"p_type": Database["public"]['Enums']["transaction_type"] }; Returns: Json
                           },
"api_warranty_void":
{ Args: { "p_id": string,"p_reason": string,"p_request_key": string }; Returns: Json
                           },
"app_assert_role":
{ Args: { "p_allowed": (string)[] }; Returns: undefined
                           },
"app_backup_tables":
{ Args: Record<PropertyKey, never>; Returns: {
              "depends_on": (string)[],"is_reference": boolean,"name": string
            }[]
                           },
"app_business_date":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"app_event":
{ Args: { "p_actor": string,"p_detail"?: Json,"p_entity": string,"p_entity_id": string,"p_event": string,"p_from_state": string,"p_request_key": string,"p_to_state": string }; Returns: undefined
                           },
"app_finance_category_key":
{ Args: { "p_category": string }; Returns: string
                           },
"app_finance_post":
{ Args: { "p_actor": string,"p_amount": number,"p_category": string,"p_description"?: string,"p_event_key": string,"p_payment_method": Database["public"]['Enums']["payment_method"],"p_repair_order_id": string,"p_reversal_of"?: string,"p_sales_order_id": string,"p_source_id": string,"p_source_kind": string,"p_type": Database["public"]['Enums']["transaction_type"] }; Returns: string
                           },
"app_purchase_receive_effects":
{ Args: { "p_actor": string,"p_po_id": string,"p_request_key": string }; Returns: undefined
                           },
"app_repair_apply_effects":
{ Args: { "p_actor": string,"p_order_id": string,"p_request_key": string,"p_to_status": string }; Returns: undefined
                           },
"app_repair_completion_lines":
{ Args: { "p_order_id": string }; Returns: Json
                           },
"app_repair_search_text":
{ Args: { "p_customer_id": string,"p_imei_sn": string,"p_readable_id": string }; Returns: string
                           },
"app_repair_transition_allowed":
{ Args: { "p_from": string,"p_to": string }; Returns: boolean
                           },
"app_repair_transition_legacy":
{ Args: { "p_actor": string,"p_from": string,"p_order_id": string,"p_to": string }; Returns: undefined
                           },
"app_request_begin":
{ Args: { "p_operation": string,"p_payload": Json,"p_request_key": string }; Returns: Json
                           },
"app_request_finish":
{ Args: { "p_request_key": string,"p_response": Json }; Returns: undefined
                           },
"app_stock_post":
{ Args: { "p_actor": string,"p_apply"?: boolean,"p_event_key": string,"p_lines": Json,"p_reference": string,"p_source_id": string,"p_source_kind": string }; Returns: string
                           },
"app_warranty_claim":
{ Args: { "p_actor": string,"p_order_id": string,"p_warranty_id": string }; Returns: undefined
                           },
"app_warranty_effective_status":
{ Args: { "p_end_date": string,"p_status": string }; Returns: string
                           },
"check_and_expire_warranties":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"col_is_null":
{ Args: { "column_name": unknown,"description"?: string,"schema_name": unknown,"table_name": unknown }; Returns: string
                           } |
{ Args: { "column_name": unknown,"description"?: string,"table_name": unknown }; Returns: string
                           },
"col_not_null":
{ Args: { "column_name": unknown,"description"?: string,"schema_name": unknown,"table_name": unknown }; Returns: string
                           } |
{ Args: { "column_name": unknown,"description"?: string,"table_name": unknown }; Returns: string
                           },
"diag":
{ Args: { "msg": unknown }; Returns: { error: true } & "Could not choose the best candidate function between: public.diag(msg => anyelement), public.diag(msg => text). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
                           } |
{ Args: { "msg": string }; Returns: { error: true } & "Could not choose the best candidate function between: public.diag(msg => anyelement), public.diag(msg => text). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
                           },
"diag_test_name":
{ Args: { "": string }; Returns: string
                           },
"do_tap":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           } |
{ Args: { "": string }; Returns: string[]
                           },
"fail":
{ Args: Record<PropertyKey, never>; Returns: string
                           } |
{ Args: { "": string }; Returns: string
                           },
"findfuncs":
{ Args: { "": string }; Returns: (string)[]
                           },
"finish":
{ Args: { "exception_on_failure"?: boolean }; Returns: string[]
                           },
"format_type_string":
{ Args: { "": string }; Returns: string
                           },
"generate_tech_id":
{ Args: { "digits"?: number,"prefix": string }; Returns: string
                           },
"get_my_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"has_unique":
{ Args: { "": string }; Returns: string
                           },
"in_todo":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_empty":
{ Args: { "": string }; Returns: string
                           },
"isnt_empty":
{ Args: { "": string }; Returns: string
                           },
"lives_ok":
{ Args: { "": string }; Returns: string
                           },
"no_plan":
{ Args: Record<PropertyKey, never>; Returns: boolean[]
                           },
"num_failed":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"os_name":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"pass":
{ Args: Record<PropertyKey, never>; Returns: string
                           } |
{ Args: { "": string }; Returns: string
                           },
"pg_version":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"pg_version_num":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"pgtap_version":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"repair_orders_search_text":
{ Args: { "ro": Omit<Database["public"]['Tables']["repair_orders"]['Row'], Database["public"]['Tables']["repair_orders"]['ComputedFields']> }; Returns: string
                           },
"runtests":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           } |
{ Args: { "": string }; Returns: string[]
                           },
"show_limit":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"show_trgm":
{ Args: { "": string }; Returns: (string)[]
                           },
"skip":
{ Args: { "": string }; Returns: string
                           } |
{ Args: { "how_many": number,"why": string }; Returns: string
                           },
"throws_ok":
{ Args: { "": string }; Returns: string
                           },
"todo":
{ Args: { "how_many": number }; Returns: boolean[]
                           } |
{ Args: { "how_many": number,"why": string }; Returns: boolean[]
                           } |
{ Args: { "why": string }; Returns: boolean[]
                           } |
{ Args: { "how_many": number,"why": string }; Returns: boolean[]
                           },
"todo_end":
{ Args: Record<PropertyKey, never>; Returns: boolean[]
                           },
"todo_start":
{ Args: Record<PropertyKey, never>; Returns: boolean[]
                           } |
{ Args: { "": string }; Returns: boolean[]
                           }
          }
          Enums: {
            "order_status": "pending_check"|"pending_quote"|"approved"|"repairing"|"waiting_parts"|"completed"|"delivered"|"cancelled","part_quality": "compatibile"|"originale"|"rigenerato"|"service_pack_original"|"incell"|"hard_oled"|"soft_oled","payment_method": "cash"|"card"|"transfer"|"wechat"|"alipay","po_status": "draft"|"ordered"|"received"|"cancelled","stock_entry_type": "purchase"|"repair"|"return"|"adjust"|"sale","transaction_type": "income"|"expense","user_role": "admin"|"technician"|"front_desk"|"partner","warranty_status": "active"|"expired"|"voided"|"claimed"
          }
          CompositeTypes: {
            "_time_trial_type": {
                        "a_time": number | null
                      }
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "order_status": ["pending_check", "pending_quote", "approved", "repairing", "waiting_parts", "completed", "delivered", "cancelled"],"part_quality": ["compatibile", "originale", "rigenerato", "service_pack_original", "incell", "hard_oled", "soft_oled"],"payment_method": ["cash", "card", "transfer", "wechat", "alipay"],"po_status": ["draft", "ordered", "received", "cancelled"],"stock_entry_type": ["purchase", "repair", "return", "adjust", "sale"],"transaction_type": ["income", "expense"],"user_role": ["admin", "technician", "front_desk", "partner"],"warranty_status": ["active", "expired", "voided", "claimed"]
          }
        }
} as const
