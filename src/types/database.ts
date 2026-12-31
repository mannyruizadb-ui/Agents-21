
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "alert_dismissals": {
                  Row: {
                    "alert_id": string,"dismissed_at": string,"id": string,"org_id": string,"plant_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_id": string,"dismissed_at"?: string,"id"?: string,"org_id": string,"plant_id": string,"user_id": string
                  }
                  Update: {
                    "alert_id"?: string,"dismissed_at"?: string,"id"?: string,"org_id"?: string,"plant_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_dismissals_alert_id_plant_id_fkey"
      columns: ["alert_id","plant_id"]
isOneToOne: false
      referencedRelation: "alert_events"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "alert_dismissals_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"alert_events": {
                  Row: {
                    "dedupe_key": string | null,"id": string,"kind": string,"org_id": string,"plant_id": string,"recipients": (string)[],"sent_at": string,"shift_instance_id": string | null,"subject_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "dedupe_key"?: string | null,"id"?: string,"kind": string,"org_id": string,"plant_id": string,"recipients": (string)[],"sent_at"?: string,"shift_instance_id"?: string | null,"subject_id"?: string | null
                  }
                  Update: {
                    "dedupe_key"?: string | null,"id"?: string,"kind"?: string,"org_id"?: string,"plant_id"?: string,"recipients"?: (string)[],"sent_at"?: string,"shift_instance_id"?: string | null,"subject_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_events_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "alert_events_shift_instance_id_plant_id_fkey"
      columns: ["shift_instance_id","plant_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"app_events": {
                  Row: {
                    "at": string,"device_id": string | null,"id": number,"name": string,"org_id": string,"plant_id": string | null,"props": NonNullable<Json>,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"device_id"?: string | null,"id"?: never,"name": string,"org_id": string,"plant_id"?: string | null,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Update: {
                    "at"?: string,"device_id"?: string | null,"id"?: never,"name"?: string,"org_id"?: string,"plant_id"?: string | null,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "app_events_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "app_events_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "app_events_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"areas": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"kind": "washroom"|"finishing"|"folding"|"packing"|"other","name": string,"org_id": string,"plant_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"kind": "washroom"|"finishing"|"folding"|"packing"|"other","name": string,"org_id": string,"plant_id": string,"sort_order"?: number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"kind"?: "washroom"|"finishing"|"folding"|"packing"|"other","name"?: string,"org_id"?: string,"plant_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "areas_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_device_id": string | null,"actor_user_id": string | null,"after": Json | null,"at": string,"before": Json | null,"entity": string,"entity_id": string | null,"id": number,"org_id": string,"plant_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_device_id"?: string | null,"actor_user_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"entity": string,"entity_id"?: string | null,"id"?: never,"org_id": string,"plant_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_device_id"?: string | null,"actor_user_id"?: string | null,"after"?: Json | null,"at"?: string,"before"?: Json | null,"entity"?: string,"entity_id"?: string | null,"id"?: never,"org_id"?: string,"plant_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_device_id_fkey"
      columns: ["actor_device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"customer_deliveries": {
                  Row: {
                    "client_id": string,"created_at": string,"customer_id": string,"delivered_at": string,"entered_by": string,"id": string,"note": string | null,"org_id": string,"plant_id": string,"staff_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"customer_id": string,"delivered_at"?: string,"entered_by": string,"id"?: string,"note"?: string | null,"org_id": string,"plant_id": string,"staff_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"customer_id"?: string,"delivered_at"?: string,"entered_by"?: string,"id"?: string,"note"?: string | null,"org_id"?: string,"plant_id"?: string,"staff_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_deliveries_customer_id_plant_id_fkey"
      columns: ["customer_id","plant_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "customer_deliveries_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "customer_deliveries_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "customer_deliveries_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"customer_delivery_lines": {
                  Row: {
                    "bins": number,"created_at": string,"delivery_id": string,"id": string,"line_no": number,"loads": number | null,"org_id": string,"plant_id": string,"queue_item_id": string | null,"wash_group_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bins": number,"created_at"?: string,"delivery_id": string,"id"?: string,"line_no": number,"loads"?: number | null,"org_id": string,"plant_id": string,"queue_item_id"?: string | null,"wash_group_id": string
                  }
                  Update: {
                    "bins"?: number,"created_at"?: string,"delivery_id"?: string,"id"?: string,"line_no"?: number,"loads"?: number | null,"org_id"?: string,"plant_id"?: string,"queue_item_id"?: string | null,"wash_group_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_delivery_lines_delivery_id_plant_id_fkey"
      columns: ["delivery_id","plant_id"]
isOneToOne: false
      referencedRelation: "customer_deliveries"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "customer_delivery_lines_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "customer_delivery_lines_queue_item_id_plant_id_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_board"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "customer_delivery_lines_queue_item_id_plant_id_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_items"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "customer_delivery_lines_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"name": string,"name_i18n": NonNullable<Json>,"org_id": string,"plant_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name": string,"name_i18n"?: NonNullable<Json>,"org_id": string,"plant_id": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"name_i18n"?: NonNullable<Json>,"org_id"?: string,"plant_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "app_version": string | null,"area_id": string,"display_languages": (string)[],"id": string,"last_seen_at": string | null,"name": string,"org_id": string,"paired_at": string,"plant_id": string,"revoked_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"area_id": string,"display_languages"?: (string)[],"id"?: string,"last_seen_at"?: string | null,"name": string,"org_id": string,"paired_at"?: string,"plant_id": string,"revoked_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "app_version"?: string | null,"area_id"?: string,"display_languages"?: (string)[],"id"?: string,"last_seen_at"?: string | null,"name"?: string,"org_id"?: string,"paired_at"?: string,"plant_id"?: string,"revoked_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "devices_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"display_messages": {
                  Row: {
                    "area_id": string | null,"body": string,"body_i18n": NonNullable<Json>,"body_lang": string,"created_at": string,"created_by": string,"expires_at": string,"id": string,"org_id": string,"plant_id": string,"retracted_at": string | null,"severity": "info"|"urgent","starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id"?: string | null,"body": string,"body_i18n"?: NonNullable<Json>,"body_lang": string,"created_at"?: string,"created_by": string,"expires_at": string,"id"?: string,"org_id": string,"plant_id": string,"retracted_at"?: string | null,"severity"?: "info"|"urgent","starts_at"?: string
                  }
                  Update: {
                    "area_id"?: string | null,"body"?: string,"body_i18n"?: NonNullable<Json>,"body_lang"?: string,"created_at"?: string,"created_by"?: string,"expires_at"?: string,"id"?: string,"org_id"?: string,"plant_id"?: string,"retracted_at"?: string | null,"severity"?: "info"|"urgent","starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "display_messages_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "display_messages_body_lang_fkey"
      columns: ["body_lang"]
isOneToOne: false
      referencedRelation: "languages"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "display_messages_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"entry_staff": {
                  Row: {
                    "active": boolean,"created_at": string,"display_name": string,"failed_pin_attempts": number,"has_pin": boolean | null,"home_shift_id": string | null,"id": string,"language": string,"locked_until": string | null,"org_id": string,"pin_hash": string | null,"plant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"display_name": string,"failed_pin_attempts"?: number,"has_pin"?: never,"home_shift_id"?: string | null,"id"?: string,"language"?: string,"locked_until"?: string | null,"org_id": string,"pin_hash"?: string | null,"plant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"display_name"?: string,"failed_pin_attempts"?: number,"has_pin"?: never,"home_shift_id"?: string | null,"id"?: string,"language"?: string,"locked_until"?: string | null,"org_id"?: string,"pin_hash"?: string | null,"plant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entry_staff_home_shift_id_plant_id_fkey"
      columns: ["home_shift_id","plant_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "entry_staff_language_fkey"
      columns: ["language"]
isOneToOne: false
      referencedRelation: "languages"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "entry_staff_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"finished_goods_entries": {
                  Row: {
                    "area_id": string,"client_id": string,"created_at": string,"entered_by": string,"id": string,"item_type_id": string,"loose_pieces": number,"note": string | null,"occurred_at": string,"org_id": string,"pack_size_used": number | null,"packs": number,"pieces": number | null,"plant_id": string,"production_date": string | null,"queue_item_id": string | null,"shift_instance_id": string | null,"source": "manual"|"queue_completion","staff_id": string | null,"station_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"wash_group_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"client_id": string,"created_at"?: string,"entered_by": string,"id"?: string,"item_type_id": string,"loose_pieces"?: number,"note"?: string | null,"occurred_at"?: string,"org_id": string,"pack_size_used"?: number | null,"packs"?: number,"pieces"?: never,"plant_id": string,"production_date"?: string | null,"queue_item_id"?: string | null,"shift_instance_id"?: string | null,"source"?: "manual"|"queue_completion","staff_id"?: string | null,"station_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"wash_group_id": string
                  }
                  Update: {
                    "area_id"?: string,"client_id"?: string,"created_at"?: string,"entered_by"?: string,"id"?: string,"item_type_id"?: string,"loose_pieces"?: number,"note"?: string | null,"occurred_at"?: string,"org_id"?: string,"pack_size_used"?: number | null,"packs"?: number,"pieces"?: never,"plant_id"?: string,"production_date"?: string | null,"queue_item_id"?: string | null,"shift_instance_id"?: string | null,"source"?: "manual"|"queue_completion","staff_id"?: string | null,"station_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"wash_group_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finished_goods_entries_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_item_type_id_plant_id_fkey"
      columns: ["item_type_id","plant_id"]
isOneToOne: false
      referencedRelation: "item_types"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "finished_goods_entries_queue_item_id_plant_id_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_board"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_queue_item_id_plant_id_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_items"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_shift_instance_id_area_id_fkey"
      columns: ["shift_instance_id","area_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "finished_goods_entries_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_station_id_plant_id_fkey"
      columns: ["station_id","plant_id"]
isOneToOne: false
      referencedRelation: "stations"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"import_batches": {
                  Row: {
                    "created_at": string,"created_by": string | null,"errors": NonNullable<Json>,"file_sha256": string | null,"id": string,"org_id": string,"plant_id": string,"rows_inserted": number,"rows_skipped": number,"rows_total": number,"source": "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","status": string,"storage_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"errors"?: NonNullable<Json>,"file_sha256"?: string | null,"id"?: string,"org_id": string,"plant_id": string,"rows_inserted"?: number,"rows_skipped"?: number,"rows_total"?: number,"source": "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","status"?: string,"storage_path"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"errors"?: NonNullable<Json>,"file_sha256"?: string | null,"id"?: string,"org_id"?: string,"plant_id"?: string,"rows_inserted"?: number,"rows_skipped"?: number,"rows_total"?: number,"source"?: "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","status"?: string,"storage_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batches_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"item_types": {
                  Row: {
                    "active": boolean,"bin_size": number | null,"category": "mat"|"linen"|"apparel"|"towel"|"mop"|"other","color_hex": string,"count_mode": "unit"|"pack","created_at": string,"id": string,"name": string,"name_i18n": NonNullable<Json>,"org_id": string,"pack_size": number | null,"pieces_per_load": number | null,"pieces_per_load_source": string | null,"plant_id": string,"sort_order": number,"stock_qty": number | null,"updated_at": string,"wash_group_id": string | null,"washed": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"bin_size"?: number | null,"category": "mat"|"linen"|"apparel"|"towel"|"mop"|"other","color_hex"?: string,"count_mode"?: "unit"|"pack","created_at"?: string,"id"?: string,"name": string,"name_i18n"?: NonNullable<Json>,"org_id": string,"pack_size"?: number | null,"pieces_per_load"?: number | null,"pieces_per_load_source"?: string | null,"plant_id": string,"sort_order"?: number,"stock_qty"?: number | null,"updated_at"?: string,"wash_group_id"?: string | null,"washed"?: boolean
                  }
                  Update: {
                    "active"?: boolean,"bin_size"?: number | null,"category"?: "mat"|"linen"|"apparel"|"towel"|"mop"|"other","color_hex"?: string,"count_mode"?: "unit"|"pack","created_at"?: string,"id"?: string,"name"?: string,"name_i18n"?: NonNullable<Json>,"org_id"?: string,"pack_size"?: number | null,"pieces_per_load"?: number | null,"pieces_per_load_source"?: string | null,"plant_id"?: string,"sort_order"?: number,"stock_qty"?: number | null,"updated_at"?: string,"wash_group_id"?: string | null,"washed"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_types_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "item_types_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"languages": {
                  Row: {
                    "code": string,"name_native": string,"rtl": boolean,"speech_recognition_tested": boolean,"ui_ready": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"name_native": string,"rtl"?: boolean,"speech_recognition_tested"?: boolean,"ui_ready"?: boolean
                  }
                  Update: {
                    "code"?: string,"name_native"?: string,"rtl"?: boolean,"speech_recognition_tested"?: boolean,"ui_ready"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"load_out_lines": {
                  Row: {
                    "created_at": string,"entered_by": string | null,"id": string,"item_type_id": string | null,"load_date": string,"org_id": string,"plant_id": string,"qty": number,"route_id": string,"special_text": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"entered_by"?: string | null,"id"?: string,"item_type_id"?: string | null,"load_date": string,"org_id": string,"plant_id": string,"qty": number,"route_id": string,"special_text"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"entered_by"?: string | null,"id"?: string,"item_type_id"?: string | null,"load_date"?: string,"org_id"?: string,"plant_id"?: string,"qty"?: number,"route_id"?: string,"special_text"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "load_out_lines_item_type_id_plant_id_fkey"
      columns: ["item_type_id","plant_id"]
isOneToOne: false
      referencedRelation: "item_types"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "load_out_lines_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "load_out_lines_route_id_plant_id_fkey"
      columns: ["route_id","plant_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"machine_down_reasons": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"id": string,"label_i18n": NonNullable<Json>,"org_id": string,"plant_id": string,"requires_details": boolean,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"id"?: string,"label_i18n": NonNullable<Json>,"org_id": string,"plant_id": string,"requires_details"?: boolean,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"id"?: string,"label_i18n"?: NonNullable<Json>,"org_id"?: string,"plant_id"?: string,"requires_details"?: boolean,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "machine_down_reasons_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"machine_status_events": {
                  Row: {
                    "client_id": string,"created_at": string,"entered_by": string | null,"id": string,"machine_id": string,"occurred_at": string,"org_id": string,"plant_id": string,"reason": string | null,"reason_code": string | null,"seq": number,"status": "down"|"up"
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"machine_id": string,"occurred_at"?: string,"org_id": string,"plant_id": string,"reason"?: string | null,"reason_code"?: string | null,"seq"?: never,"status": "down"|"up"
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"machine_id"?: string,"occurred_at"?: string,"org_id"?: string,"plant_id"?: string,"reason"?: string | null,"reason_code"?: string | null,"seq"?: never,"status"?: "down"|"up"
                  }
                  Relationships: [
                    {
      foreignKeyName: "machine_status_events_machine_id_plant_id_fkey"
      columns: ["machine_id","plant_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "machine_status_events_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "machine_status_events_reason_fkey"
      columns: ["plant_id","reason_code"]
isOneToOne: false
      referencedRelation: "machine_down_reasons"
      referencedColumns: ["plant_id","code"]
    }
                  ]
                },"machines": {
                  Row: {
                    "active": boolean,"area_id": string,"created_at": string,"external_ref": string | null,"id": string,"kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","load_factor": number,"model": string | null,"name": string,"name_i18n": NonNullable<Json>,"org_id": string,"plant_id": string,"vendor": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"area_id": string,"created_at"?: string,"external_ref"?: string | null,"id"?: string,"kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","load_factor"?: number,"model"?: string | null,"name": string,"name_i18n"?: NonNullable<Json>,"org_id": string,"plant_id": string,"vendor"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"area_id"?: string,"created_at"?: string,"external_ref"?: string | null,"id"?: string,"kind"?: "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","load_factor"?: number,"model"?: string | null,"name"?: string,"name_i18n"?: NonNullable<Json>,"org_id"?: string,"plant_id"?: string,"vendor"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "machines_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "machines_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"manager_shift_assignments": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"membership_id": string,"org_id": string,"plant_id": string,"shift_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"membership_id": string,"org_id": string,"plant_id": string,"shift_id": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"membership_id"?: string,"org_id"?: string,"plant_id"?: string,"shift_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "manager_shift_assignments_membership_id_fkey"
      columns: ["membership_id"]
isOneToOne: false
      referencedRelation: "memberships"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "manager_shift_assignments_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "manager_shift_assignments_shift_id_plant_id_fkey"
      columns: ["shift_id","plant_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"memberships": {
                  Row: {
                    "alert_levels": NonNullable<Json>,"can_edit_load_factors": boolean,"can_enter_load_out": boolean,"can_manage_staff": boolean,"created_at": string,"id": string,"notify_machine_down": boolean,"notify_washer_idle": boolean,"org_id": string,"plant_id": string | null,"revoked_at": string | null,"role": "owner"|"manager"|"lead"|"viewer"|"display","user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_levels"?: NonNullable<Json>,"can_edit_load_factors"?: boolean,"can_enter_load_out"?: boolean,"can_manage_staff"?: boolean,"created_at"?: string,"id"?: string,"notify_machine_down": boolean,"notify_washer_idle"?: boolean,"org_id": string,"plant_id"?: string | null,"revoked_at"?: string | null,"role": "owner"|"manager"|"lead"|"viewer"|"display","user_id": string
                  }
                  Update: {
                    "alert_levels"?: NonNullable<Json>,"can_edit_load_factors"?: boolean,"can_enter_load_out"?: boolean,"can_manage_staff"?: boolean,"created_at"?: string,"id"?: string,"notify_machine_down"?: boolean,"notify_washer_idle"?: boolean,"org_id"?: string,"plant_id"?: string | null,"revoked_at"?: string | null,"role"?: "owner"|"manager"|"lead"|"viewer"|"display","user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "memberships_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"slug": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pairing_codes": {
                  Row: {
                    "area_id": string,"code": string,"consumed_at": string | null,"created_by": string,"device_name": string,"expires_at": string,"org_id": string,"plant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"code": string,"consumed_at"?: string | null,"created_by": string,"device_name": string,"expires_at": string,"org_id": string,"plant_id": string
                  }
                  Update: {
                    "area_id"?: string,"code"?: string,"consumed_at"?: string | null,"created_by"?: string,"device_name"?: string,"expires_at"?: string,"org_id"?: string,"plant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pairing_codes_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "pairing_codes_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"plant_holidays": {
                  Row: {
                    "active": boolean,"created_at": string,"day": number | null,"id": string,"month": number,"name": string,"name_i18n": NonNullable<Json>,"nth": number | null,"org_id": string,"plant_id": string,"updated_at": string,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"day"?: number | null,"id"?: string,"month": number,"name": string,"name_i18n"?: NonNullable<Json>,"nth"?: number | null,"org_id": string,"plant_id": string,"updated_at"?: string,"weekday"?: number | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"day"?: number | null,"id"?: string,"month"?: number,"name"?: string,"name_i18n"?: NonNullable<Json>,"nth"?: number | null,"org_id"?: string,"plant_id"?: string,"updated_at"?: string,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "plant_holidays_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"plants": {
                  Row: {
                    "created_at": string,"default_language": string,"display_reload_local_time": string,"enabled_languages": (string)[],"estimate_amber_minutes": number,"estimate_red_minutes": number,"id": string,"name": string,"org_id": string,"production_day_start": string,"staff_pin_reuse_minutes": number,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_language"?: string,"display_reload_local_time"?: string,"enabled_languages"?: (string)[],"estimate_amber_minutes"?: number,"estimate_red_minutes"?: number,"id"?: string,"name": string,"org_id": string,"production_day_start"?: string,"staff_pin_reuse_minutes"?: number,"timezone"?: string
                  }
                  Update: {
                    "created_at"?: string,"default_language"?: string,"display_reload_local_time"?: string,"enabled_languages"?: (string)[],"estimate_amber_minutes"?: number,"estimate_red_minutes"?: number,"id"?: string,"name"?: string,"org_id"?: string,"production_day_start"?: string,"staff_pin_reuse_minutes"?: number,"timezone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plants_default_language_fkey"
      columns: ["default_language"]
isOneToOne: false
      referencedRelation: "languages"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "plants_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "a11y_prefs": NonNullable<Json>,"created_at": string,"full_name": string | null,"language": string,"notify_email": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "a11y_prefs"?: NonNullable<Json>,"created_at"?: string,"full_name"?: string | null,"language"?: string,"notify_email"?: boolean,"user_id": string
                  }
                  Update: {
                    "a11y_prefs"?: NonNullable<Json>,"created_at"?: string,"full_name"?: string | null,"language"?: string,"notify_email"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_language_fkey"
      columns: ["language"]
isOneToOne: false
      referencedRelation: "languages"
      referencedColumns: ["code"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"org_id": string,"p256dh": string,"plant_id": string,"revoked_at": string | null,"updated_at": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"org_id": string,"p256dh": string,"plant_id": string,"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"org_id"?: string,"p256dh"?: string,"plant_id"?: string,"revoked_at"?: string | null,"updated_at"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"queue_items": {
                  Row: {
                    "area_id": string,"assigned_machine_id": string | null,"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,"client_id": string,"completed_at": string | null,"created_at": string,"created_by": string,"customer_id": string | null,"from_estimate": boolean,"id": string,"is_rewash": boolean,"is_rush": boolean,"item_type_id": string | null,"loads_started": number,"note": string | null,"org_id": string,"plant_id": string,"position": number,"qty": number,"started_at": string | null,"status": "queued"|"in_progress"|"done"|"cancelled","unit": "load"|"basket"|"bin"|"piece"|"pack","updated_at": string,"updated_by": string | null,"updated_by_staff_id": string | null,"version": number,"wash_group_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"assigned_machine_id"?: string | null,"assigned_machine_kind"?: never,"client_id": string,"completed_at"?: string | null,"created_at"?: string,"created_by": string,"customer_id"?: string | null,"from_estimate"?: boolean,"id"?: string,"is_rewash"?: boolean,"is_rush"?: boolean,"item_type_id"?: string | null,"loads_started"?: number,"note"?: string | null,"org_id": string,"plant_id": string,"position": number,"qty": number,"started_at"?: string | null,"status"?: "queued"|"in_progress"|"done"|"cancelled","unit": "load"|"basket"|"bin"|"piece"|"pack","updated_at"?: string,"updated_by"?: string | null,"updated_by_staff_id"?: string | null,"version"?: number,"wash_group_id": string
                  }
                  Update: {
                    "area_id"?: string,"assigned_machine_id"?: string | null,"assigned_machine_kind"?: never,"client_id"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"customer_id"?: string | null,"from_estimate"?: boolean,"id"?: string,"is_rewash"?: boolean,"is_rush"?: boolean,"item_type_id"?: string | null,"loads_started"?: number,"note"?: string | null,"org_id"?: string,"plant_id"?: string,"position"?: number,"qty"?: number,"started_at"?: string | null,"status"?: "queued"|"in_progress"|"done"|"cancelled","unit"?: "load"|"basket"|"bin"|"piece"|"pack","updated_at"?: string,"updated_by"?: string | null,"updated_by_staff_id"?: string | null,"version"?: number,"wash_group_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "queue_items_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_assigned_washer_fkey"
      columns: ["assigned_machine_id","area_id","assigned_machine_kind"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id","area_id","kind"]
    },{
      foreignKeyName: "queue_items_customer_fkey"
      columns: ["customer_id","plant_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_item_type_id_plant_id_fkey"
      columns: ["item_type_id","plant_id"]
isOneToOne: false
      referencedRelation: "item_types"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "queue_items_updated_by_staff_id_plant_id_fkey"
      columns: ["updated_by_staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_updated_by_staff_id_plant_id_fkey"
      columns: ["updated_by_staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"route_load_events": {
                  Row: {
                    "client_id": string,"created_at": string,"entered_by": string | null,"id": string,"load_date": string,"loaded": boolean,"occurred_at": string,"org_id": string,"plant_id": string,"route_id": string,"seq": number
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"load_date": string,"loaded": boolean,"occurred_at"?: string,"org_id": string,"plant_id": string,"route_id": string,"seq"?: never
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"load_date"?: string,"loaded"?: boolean,"occurred_at"?: string,"org_id"?: string,"plant_id"?: string,"route_id"?: string,"seq"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "route_load_events_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "route_load_events_route_id_plant_id_fkey"
      columns: ["route_id","plant_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"routes": {
                  Row: {
                    "active": boolean,"created_at": string,"days_of_week": (number)[],"id": string,"load_time": string,"name": string,"org_id": string,"plant_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"days_of_week": (number)[],"id"?: string,"load_time": string,"name": string,"org_id": string,"plant_id": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"days_of_week"?: (number)[],"id"?: string,"load_time"?: string,"name"?: string,"org_id"?: string,"plant_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "routes_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"shared_devices": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"label": string,"last_used_at": string | null,"org_id": string,"plant_id": string,"revoked_at": string | null,"revoked_by": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"label": string,"last_used_at"?: string | null,"org_id": string,"plant_id": string,"revoked_at"?: string | null,"revoked_by"?: string | null,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"label"?: string,"last_used_at"?: string | null,"org_id"?: string,"plant_id"?: string,"revoked_at"?: string | null,"revoked_by"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shared_devices_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"shift_crew_hours": {
                  Row: {
                    "area_id": string,"crew_count": number,"entered_at": string,"entered_by": string,"id": string,"labor_hours": number,"org_id": string,"plant_id": string,"shift_instance_id": string,"staff_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"crew_count": number,"entered_at"?: string,"entered_by": string,"id"?: string,"labor_hours": number,"org_id": string,"plant_id": string,"shift_instance_id": string,"staff_id"?: string | null
                  }
                  Update: {
                    "area_id"?: string,"crew_count"?: number,"entered_at"?: string,"entered_by"?: string,"id"?: string,"labor_hours"?: number,"org_id"?: string,"plant_id"?: string,"shift_instance_id"?: string,"staff_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_crew_hours_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "shift_crew_hours_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "shift_crew_hours_shift_instance_id_area_id_fkey"
      columns: ["shift_instance_id","area_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "shift_crew_hours_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "shift_crew_hours_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"shift_instances": {
                  Row: {
                    "area_id": string,"business_date": string,"ends_at": string,"id": string,"org_id": string,"plant_id": string,"production_date": string,"shift_id": string,"skipped_at": string | null,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"business_date": string,"ends_at": string,"id"?: string,"org_id": string,"plant_id": string,"production_date": string,"shift_id": string,"skipped_at"?: string | null,"starts_at": string
                  }
                  Update: {
                    "area_id"?: string,"business_date"?: string,"ends_at"?: string,"id"?: string,"org_id"?: string,"plant_id"?: string,"production_date"?: string,"shift_id"?: string,"skipped_at"?: string | null,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_instances_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "shift_instances_shift_id_area_id_fkey"
      columns: ["shift_id","area_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "shift_instances_shift_id_plant_id_fkey"
      columns: ["shift_id","plant_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"shifts": {
                  Row: {
                    "active": boolean,"area_id": string,"created_at": string,"days_of_week": (number)[],"end_local": string,"id": string,"name": string,"org_id": string,"plant_id": string,"start_local": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"area_id": string,"created_at"?: string,"days_of_week": (number)[],"end_local": string,"id"?: string,"name": string,"org_id": string,"plant_id": string,"start_local": string
                  }
                  Update: {
                    "active"?: boolean,"area_id"?: string,"created_at"?: string,"days_of_week"?: (number)[],"end_local"?: string,"id"?: string,"name"?: string,"org_id"?: string,"plant_id"?: string,"start_local"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shifts_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "shifts_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"sign_in_lockouts": {
                  Row: {
                    "attempts": number,"key_hash": string,"key_kind": string,"last_locked_until": string | null,"lock_level": number,"locked_until": string | null,"updated_at": string,"window_started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"key_hash": string,"key_kind": string,"last_locked_until"?: string | null,"lock_level"?: number,"locked_until"?: string | null,"updated_at"?: string,"window_started_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"key_hash"?: string,"key_kind"?: string,"last_locked_until"?: string | null,"lock_level"?: number,"locked_until"?: string | null,"updated_at"?: string,"window_started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"soil_estimates": {
                  Row: {
                    "client_id": string,"entered_at": string,"entered_by": string,"id": string,"note": string | null,"org_id": string,"plant_id": string,"qty": number,"recorded_at": string | null,"staff_id": string | null,"unit": "load"|"basket"|"bin"|"piece"|"pack","wash_group_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"entered_at"?: string,"entered_by": string,"id"?: string,"note"?: string | null,"org_id": string,"plant_id": string,"qty": number,"recorded_at"?: string | null,"staff_id"?: string | null,"unit": "load"|"basket"|"bin"|"piece"|"pack","wash_group_id": string
                  }
                  Update: {
                    "client_id"?: string,"entered_at"?: string,"entered_by"?: string,"id"?: string,"note"?: string | null,"org_id"?: string,"plant_id"?: string,"qty"?: number,"recorded_at"?: string | null,"staff_id"?: string | null,"unit"?: "load"|"basket"|"bin"|"piece"|"pack","wash_group_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "soil_estimates_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "soil_estimates_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "soil_estimates_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "soil_estimates_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"staff_sessions": {
                  Row: {
                    "auth_user_id": string,"confirmed_at": string,"consumed_at": string | null,"expires_at": string,"id": string,"org_id": string,"plant_id": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth_user_id": string,"confirmed_at"?: string,"consumed_at"?: string | null,"expires_at": string,"id"?: string,"org_id": string,"plant_id": string,"staff_id": string
                  }
                  Update: {
                    "auth_user_id"?: string,"confirmed_at"?: string,"consumed_at"?: string | null,"expires_at"?: string,"id"?: string,"org_id"?: string,"plant_id"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_sessions_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "staff_sessions_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "staff_sessions_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"stations": {
                  Row: {
                    "active": boolean,"area_id": string,"created_at": string,"id": string,"kind": "ironer"|"folder"|"mat_roller"|"packing"|"washroom"|"other","name": string,"org_id": string,"plant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"area_id": string,"created_at"?: string,"id"?: string,"kind": "ironer"|"folder"|"mat_roller"|"packing"|"washroom"|"other","name": string,"org_id": string,"plant_id": string
                  }
                  Update: {
                    "active"?: boolean,"area_id"?: string,"created_at"?: string,"id"?: string,"kind"?: "ironer"|"folder"|"mat_roller"|"packing"|"washroom"|"other","name"?: string,"org_id"?: string,"plant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stations_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "stations_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assignee_user_ids": (string)[],"body": string,"client_id": string,"created_at": string,"created_by": string | null,"done_at": string | null,"done_by": string | null,"done_note": string | null,"id": string,"org_id": string,"plant_id": string,"reviewed_at": string | null,"reviewed_by": string | null,"sent_to_owner_fallback": boolean,"to_on_duty": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_user_ids": (string)[],"body": string,"client_id": string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"done_note"?: string | null,"id"?: string,"org_id": string,"plant_id": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sent_to_owner_fallback"?: boolean,"to_on_duty": boolean
                  }
                  Update: {
                    "assignee_user_ids"?: (string)[],"body"?: string,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"done_at"?: string | null,"done_by"?: string | null,"done_note"?: string | null,"id"?: string,"org_id"?: string,"plant_id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sent_to_owner_fallback"?: boolean,"to_on_duty"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"wash_formulas": {
                  Row: {
                    "active": boolean,"created_at": string,"cycle_minutes": number | null,"external_no": string,"id": string,"name": string | null,"org_id": string,"plant_id": string,"wash_group_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"cycle_minutes"?: number | null,"external_no": string,"id"?: string,"name"?: string | null,"org_id": string,"plant_id": string,"wash_group_id"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"cycle_minutes"?: number | null,"external_no"?: string,"id"?: string,"name"?: string | null,"org_id"?: string,"plant_id"?: string,"wash_group_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "wash_formulas_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "wash_formulas_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"wash_groups": {
                  Row: {
                    "active": boolean,"allow_basket_estimates": boolean,"allow_bin_estimates": boolean,"baskets_per_load": number | null,"category": string,"color_hex": string,"color_hex_2": string | null,"created_at": string,"customer_id": string | null,"default_estimate_unit": "load"|"basket"|"bin"|"piece"|"pack","id": string,"loads_per_basket": number | null,"loads_per_bin": number | null,"name": string,"name_i18n": NonNullable<Json>,"org_id": string,"plant_id": string,"ships_next_morning": boolean,"sort_order": number,"updated_at": string,"wash_formula_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"allow_basket_estimates"?: boolean,"allow_bin_estimates"?: boolean,"baskets_per_load"?: number | null,"category"?: string,"color_hex"?: string,"color_hex_2"?: string | null,"created_at"?: string,"customer_id"?: string | null,"default_estimate_unit"?: "load"|"basket"|"bin"|"piece"|"pack","id"?: string,"loads_per_basket"?: number | null,"loads_per_bin"?: number | null,"name": string,"name_i18n"?: NonNullable<Json>,"org_id": string,"plant_id": string,"ships_next_morning"?: boolean,"sort_order"?: number,"updated_at"?: string,"wash_formula_id"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"allow_basket_estimates"?: boolean,"allow_bin_estimates"?: boolean,"baskets_per_load"?: number | null,"category"?: string,"color_hex"?: string,"color_hex_2"?: string | null,"created_at"?: string,"customer_id"?: string | null,"default_estimate_unit"?: "load"|"basket"|"bin"|"piece"|"pack","id"?: string,"loads_per_basket"?: number | null,"loads_per_bin"?: number | null,"name"?: string,"name_i18n"?: NonNullable<Json>,"org_id"?: string,"plant_id"?: string,"ships_next_morning"?: boolean,"sort_order"?: number,"updated_at"?: string,"wash_formula_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "wash_groups_customer_fkey"
      columns: ["customer_id","plant_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "wash_groups_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "wash_groups_wash_formula_fkey"
      columns: ["wash_formula_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_formulas"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"washer_cycles": {
                  Row: {
                    "area_id": string,"client_id": string | null,"created_at": string,"customer_id": string | null,"ended_at": string | null,"entered_by": string | null,"external_id": string | null,"id": string,"import_batch_id": string | null,"is_rewash": boolean,"load_count": number,"load_factor_used": number,"machine_id": string | null,"off_queue": boolean | null,"off_queue_reason": string | null,"org_id": string,"plant_id": string,"production_date": string | null,"queue_item_id": string | null,"raw": Json | null,"shift_instance_id": string | null,"source": "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","staff_id": string | null,"started_at": string,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"wash_formula_id": string | null,"wash_group_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": string,"client_id"?: string | null,"created_at"?: string,"customer_id"?: string | null,"ended_at"?: string | null,"entered_by"?: string | null,"external_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"is_rewash"?: boolean,"load_count"?: number,"load_factor_used": number,"machine_id"?: string | null,"off_queue"?: boolean | null,"off_queue_reason"?: string | null,"org_id": string,"plant_id": string,"production_date"?: string | null,"queue_item_id"?: string | null,"raw"?: Json | null,"shift_instance_id"?: string | null,"source": "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","staff_id"?: string | null,"started_at": string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"wash_formula_id"?: string | null,"wash_group_id"?: string | null
                  }
                  Update: {
                    "area_id"?: string,"client_id"?: string | null,"created_at"?: string,"customer_id"?: string | null,"ended_at"?: string | null,"entered_by"?: string | null,"external_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"is_rewash"?: boolean,"load_count"?: number,"load_factor_used"?: number,"machine_id"?: string | null,"off_queue"?: boolean | null,"off_queue_reason"?: string | null,"org_id"?: string,"plant_id"?: string,"production_date"?: string | null,"queue_item_id"?: string | null,"raw"?: Json | null,"shift_instance_id"?: string | null,"source"?: "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","staff_id"?: string | null,"started_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"wash_formula_id"?: string | null,"wash_group_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "washer_cycles_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_customer_fkey"
      columns: ["customer_id","plant_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_import_batch_id_plant_id_fkey"
      columns: ["import_batch_id","plant_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_machine_id_plant_id_fkey"
      columns: ["machine_id","plant_id"]
isOneToOne: false
      referencedRelation: "machines"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "washer_cycles_queue_item_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_board"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_queue_item_fkey"
      columns: ["queue_item_id","plant_id"]
isOneToOne: false
      referencedRelation: "queue_items"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_shift_instance_id_area_id_fkey"
      columns: ["shift_instance_id","area_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "washer_cycles_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_staff_id_plant_id_fkey"
      columns: ["staff_id","plant_id"]
isOneToOne: false
      referencedRelation: "entry_staff_public"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_wash_formula_id_plant_id_fkey"
      columns: ["wash_formula_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_formulas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                }
          }
          Views: {
            "current_soil_estimates": {
                  Row: {
                    "age_minutes": number | null,"entered_at": string,"estimate_id": string,"freshness": string | null,"has_conversion": boolean | null,"loads_left": number | null,"org_id": string,"plant_id": string,"qty": number,"qty_loads": number | null,"unit": "load"|"basket"|"bin"|"piece"|"pack","wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": NonNullable<Json>
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "soil_estimates_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "soil_estimates_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"daily_reconciliation": {
                  Row: {
                    "approximate": boolean | null,"clean_backlog_loads_approx": number | null,"est_loads_end": number | null,"est_loads_start": number | null,"estimate_error_pct": number | null,"finished_incomplete": boolean | null,"items_finished": number | null,"loads_finished_approx": number | null,"loads_finished_partial_approx": number | null,"loads_run": number | null,"org_id": string | null,"pieces_finished": number | null,"pieces_without_conversion": number | null,"plant_id": string | null,"production_date": string | null,"rewash_loads": number | null,"standard_loads": number | null,"wash_group_id": string | null,"wash_group_name": string,"wash_group_name_i18n": NonNullable<Json>
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"entry_staff_public": {
                  Row: {
                    "active": boolean,"created_at": string,"display_name": string,"has_pin": boolean | null,"home_shift_id": string | null,"id": string,"language": string,"org_id": string,"plant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "active"?: boolean | null,"created_at"?: string | null,"display_name"?: string | null,"has_pin"?: boolean | null,"home_shift_id"?: string | null,"id"?: string | null,"language"?: string | null,"org_id"?: string | null,"plant_id"?: string | null,"updated_at"?: string | null
                         }
                        Update: {
                           "active"?: boolean | null,"created_at"?: string | null,"display_name"?: string | null,"has_pin"?: boolean | null,"home_shift_id"?: string | null,"id"?: string | null,"language"?: string | null,"org_id"?: string | null,"plant_id"?: string | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "entry_staff_home_shift_id_plant_id_fkey"
      columns: ["home_shift_id","plant_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "entry_staff_language_fkey"
      columns: ["language"]
isOneToOne: false
      referencedRelation: "languages"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "entry_staff_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"finished_by_shift": {
                  Row: {
                    "approximate": boolean | null,"area_id": string,"has_conversion": boolean | null,"item_type_id": string,"loads_approx": number | null,"loose_pieces": number | null,"org_id": string,"packs": number | null,"pieces": number | null,"plant_id": string,"production_date": string | null,"shift_instance_id": string | null,"station_id": string | null,"wash_group_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "finished_goods_entries_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_item_type_id_plant_id_fkey"
      columns: ["item_type_id","plant_id"]
isOneToOne: false
      referencedRelation: "item_types"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "finished_goods_entries_shift_instance_id_area_id_fkey"
      columns: ["shift_instance_id","area_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "finished_goods_entries_station_id_plant_id_fkey"
      columns: ["station_id","plant_id"]
isOneToOne: false
      referencedRelation: "stations"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "finished_goods_entries_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"queue_board": {
                  Row: {
                    "approximate": boolean | null,"area_id": string,"assigned_machine_id": string | null,"assigned_machine_name": string | null,"created_at": string,"id": string,"is_rewash": boolean,"is_rush": boolean,"item_color_hex": string | null,"item_name": string | null,"item_name_i18n": Json | null,"item_type_id": string | null,"loads_needed": number | null,"loads_remaining": number | null,"loads_started": number,"note": string | null,"org_id": string,"plant_id": string,"position": number,"qty": number,"qty_loads": number | null,"started_at": string | null,"status": "queued"|"in_progress"|"done"|"cancelled","unit": "load"|"basket"|"bin"|"piece"|"pack","version": number,"wash_group_color_hex": string,"wash_group_color_hex_2": string | null,"wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": NonNullable<Json>
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "queue_items_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_item_type_id_plant_id_fkey"
      columns: ["item_type_id","plant_id"]
isOneToOne: false
      referencedRelation: "item_types"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "queue_items_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "queue_items_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                },"washroom_by_shift": {
                  Row: {
                    "approximate": boolean | null,"area_id": string,"loads_run": number | null,"org_id": string,"plant_id": string,"production_date": string | null,"rewash_loads": number | null,"shift_instance_id": string | null,"standard_loads": number | null,"wash_group_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "washer_cycles_area_id_plant_id_fkey"
      columns: ["area_id","plant_id"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["id","plant_id"]
    },{
      foreignKeyName: "washer_cycles_plant_id_org_id_fkey"
      columns: ["plant_id","org_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "washer_cycles_shift_instance_id_area_id_fkey"
      columns: ["shift_instance_id","area_id"]
isOneToOne: false
      referencedRelation: "shift_instances"
      referencedColumns: ["id","area_id"]
    },{
      foreignKeyName: "washer_cycles_wash_group_id_plant_id_fkey"
      columns: ["wash_group_id","plant_id"]
isOneToOne: false
      referencedRelation: "wash_groups"
      referencedColumns: ["id","plant_id"]
    }
                  ]
                }
          }
          Functions: {
            "add_missed_washer_load":
{ Args: { "p_client_id": string,"p_is_rewash": boolean,"p_machine_id": string,"p_queue_item_id"?: string,"p_started_at": string,"p_wash_group_id": string }; Returns: Database["public"]['CompositeTypes']["washer_load_result"]
                          SetofOptions: {
        from: "*"
        to: "washer_load_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"cancel_queue_item":
{ Args: { "p_expected_version": number,"p_id": string }; Returns: {
              "area_id": string,
"assigned_machine_id": string | null,
"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,
"client_id": string,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string | null,
"from_estimate": boolean,
"id": string,
"is_rewash": boolean,
"is_rush": boolean,
"item_type_id": string | null,
"loads_started": number,
"note": string | null,
"org_id": string,
"plant_id": string,
"position": number,
"qty": number,
"started_at": string | null,
"status": "queued"|"in_progress"|"done"|"cancelled",
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"updated_at": string,
"updated_by": string | null,
"updated_by_staff_id": string | null,
"version": number,
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "queue_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_push_alerts":
{ Args: Record<PropertyKey, never>; Returns: {
              "alert_created": string,"alert_id": string,"area_name": string,"auth": string,"down_since": string,"endpoint": string,"language": string,"machine_id": string,"machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","machine_name": string,"org_id": string,"p256dh": string,"plant_id": string,"plant_name": string,"reason_code": string,"reason_label_i18n": Json,"still_down": boolean,"subscription_id": string,"user_id": string
            }[]
                           },
"claim_push_notifications":
{ Args: Record<PropertyKey, never>; Returns: {
              "alert_created": string,"alert_id": string,"auth": string,"endpoint": string,"kind": string,"language": string,"org_id": string,"p256dh": string,"payload": Json,"plant_id": string,"plant_name": string,"subscription_id": string,"user_id": string
            }[]
                           },
"clear_my_alerts":
{ Args: { "p_alert_ids": (string)[],"p_plant_id": string }; Returns: {
              "alert_id": string
            }[]
                           },
"clear_my_finished_alerts":
{ Args: { "p_plant_id": string }; Returns: number
                           },
"complete_task":
{ Args: { "p_note"?: string,"p_task_id": string }; Returns: Database["public"]['CompositeTypes']["task_result"]
                          SetofOptions: {
        from: "*"
        to: "task_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"copy_load_out_from":
{ Args: { "p_from_date": string,"p_plant_id": string,"p_to_date": string }; Returns: number
                           },
"create_pairing_code":
{ Args: { "p_area_id": string,"p_device_name": string }; Returns: Database["public"]['CompositeTypes']["pairing_code_result"]
                          SetofOptions: {
        from: "*"
        to: "pairing_code_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_queue_item":
{ Args: { "p_area_id": string,"p_assigned_machine_id"?: string,"p_client_id": string,"p_is_rewash"?: boolean,"p_is_rush"?: boolean,"p_item_type_id"?: string,"p_note"?: string,"p_qty": number,"p_unit": "load"|"basket"|"bin"|"piece"|"pack","p_wash_group_id"?: string }; Returns: {
              "area_id": string,
"assigned_machine_id": string | null,
"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,
"client_id": string,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string | null,
"from_estimate": boolean,
"id": string,
"is_rewash": boolean,
"is_rush": boolean,
"item_type_id": string | null,
"loads_started": number,
"note": string | null,
"org_id": string,
"plant_id": string,
"position": number,
"qty": number,
"started_at": string | null,
"status": "queued"|"in_progress"|"done"|"cancelled",
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"updated_at": string,
"updated_by": string | null,
"updated_by_staff_id": string | null,
"version": number,
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "queue_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_task":
{ Args: { "p_assignee_user_id"?: string,"p_body": string,"p_client_id": string,"p_plant_id": string }; Returns: Database["public"]['CompositeTypes']["task_result"]
                          SetofOptions: {
        from: "*"
        to: "task_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"finished_goods_over_stock":
{ Args: { "p_item_type_id": string,"p_total_after": number }; Returns: boolean
                           },
"get_customer_deliveries":
{ Args: { "p_customer_id"?: string,"p_plant_id": string,"p_since"?: string }; Returns: {
              "customer_id": string,"customer_name": string,"customer_name_i18n": Json,"delivered_at": string,"delivery_id": string,"entered_by_name": string,"lines": Json,"note": string,"void_reason": string,"voided": boolean,"voided_at": string
            }[]
                           },
"get_day_report":
{ Args: { "p_plant_id": string,"p_production_date": string }; Returns: Json
                           },
"get_finished_goods_entries":
{ Args: { "p_area_id"?: string,"p_limit"?: number,"p_plant_id": string,"p_production_date"?: string }; Returns: {
              "area_id": string,"entered_by_name": string,"entry_id": string,"item_name": string,"item_name_i18n": Json,"item_type_id": string,"loose_pieces": number,"note": string,"occurred_at": string,"pack_size_used": number,"packs": number,"pieces": number,"production_date": string,"shift_instance_id": string,"void_reason": string,"voided_at": string,"voided_by_name": string,"wash_group_id": string
            }[]
                           },
"get_finished_goods_shift":
{ Args: { "p_area_id": string }; Returns: Json
                           },
"get_item_stock":
{ Args: { "p_plant_id": string }; Returns: {
              "item_type_id": string,"stock_qty": number
            }[]
                           },
"get_load_out_board":
{ Args: { "p_load_date"?: string,"p_plant_id": string }; Returns: Json
                           },
"get_machine_status":
{ Args: { "p_plant_id": string }; Returns: {
              "active": boolean,"area_id": string,"area_name": string,"kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","machine_id": string,"machine_name": string,"machine_name_i18n": Json,"reason": string,"reason_code": string,"reason_label_i18n": Json,"server_time": string,"since": string,"status": "down"|"up","status_by_name": string
            }[]
                           },
"get_machine_status_history":
{ Args: { "p_limit"?: number,"p_machine_id"?: string,"p_plant_id": string,"p_since"?: string }; Returns: {
              "area_id": string,"entered_by_name": string,"event_id": string,"kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","machine_id": string,"machine_name": string,"occurred_at": string,"reason": string,"reason_code": string,"reason_label_i18n": Json,"status": "down"|"up"
            }[]
                           },
"get_my_alert_count":
{ Args: { "p_plant_id": string,"p_since"?: string }; Returns: number
                           },
"get_my_alerts":
{ Args: { "p_limit"?: number,"p_plant_id": string }; Returns: {
              "alert_id": string,"can_clear": boolean,"created_at": string,"kind": string,"payload": Json,"still_current": boolean
            }[]
                           },
"get_my_fix_shifts":
{ Args: { "p_area_id": string }; Returns: {
              "ends_at": string,"id": string,"shift_id": string,"starts_at": string
            }[]
                           },
"get_off_queue_starts":
{ Args: { "p_plant_id": string,"p_production_date"?: string }; Returns: {
              "by_wash_group": Json,"last_at": string,"loads": number,"reason": string,"starts": number
            }[]
                           },
"get_pending_push_alerts":
{ Args: Record<PropertyKey, never>; Returns: {
              "alert_created": string,"alert_id": string,"area_name": string,"auth": string,"down_since": string,"endpoint": string,"language": string,"machine_id": string,"machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other","machine_name": string,"org_id": string,"p256dh": string,"plant_id": string,"plant_name": string,"reason_code": string,"reason_label_i18n": Json,"still_down": boolean,"subscription_id": string,"user_id": string
            }[]
                           },
"get_pending_push_notifications":
{ Args: Record<PropertyKey, never>; Returns: {
              "alert_created": string,"alert_id": string,"auth": string,"endpoint": string,"kind": string,"language": string,"org_id": string,"p256dh": string,"payload": Json,"plant_id": string,"plant_name": string,"subscription_id": string,"user_id": string
            }[]
                           },
"get_queue":
{ Args: { "p_area_id": string }; Returns: {
              "approximate": boolean,"area_id": string,"assigned_machine_id": string,"assigned_machine_name": string,"created_at": string,"created_by_name": string,"from_estimate": boolean,"id": string,"is_rewash": boolean,"is_rush": boolean,"item_color_hex": string,"item_name": string,"item_name_i18n": Json,"item_type_id": string,"loads_needed": number,"loads_remaining": number,"loads_started": number,"note": string,"org_id": string,"plant_id": string,"position": number,"qty": number,"qty_loads": number,"started_at": string,"status": "queued"|"in_progress"|"done"|"cancelled","unit": "load"|"basket"|"bin"|"piece"|"pack","version": number,"wash_group_color_hex": string,"wash_group_color_hex_2": string,"wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": Json
            }[]
                           },
"get_recent_washer_loads":
{ Args: { "p_machine_id"?: string,"p_plant_id": string }; Returns: {
              "area_id": string,"fixable_until": string,"id": string,"is_rewash": boolean,"machine_id": string,"machine_name": string,"production_date": string,"queue_item_id": string,"shift_instance_id": string,"source": "manual"|"accuflow_csv"|"accuflow_api"|"manual_correction","started_at": string,"void_reason": string,"voided_at": string,"wash_group_id": string,"wash_group_name": string
            }[]
                           },
"get_shift_report":
{ Args: { "p_shift_instance_id": string }; Returns: Json
                           },
"get_soil_estimate_entries":
{ Args: { "p_limit"?: number,"p_plant_id": string,"p_since"?: string,"p_wash_group_id"?: string }; Returns: {
              "entered_at": string,"entered_by_name": string,"estimate_id": string,"note": string,"qty": number,"qty_loads": number,"unit": "load"|"basket"|"bin"|"piece"|"pack","wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": Json
            }[]
                           },
"get_tasks":
{ Args: { "p_include_done"?: boolean,"p_plant_id": string }; Returns: Database["public"]['CompositeTypes']["task_result"][]
                          SetofOptions: {
        from: "*"
        to: "task_result"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_unstaffed_shifts":
{ Args: { "p_hours"?: number,"p_plant_id": string }; Returns: {
              "area_id": string,"area_name": string,"ends_at": string,"running_now": boolean,"shift_id": string,"shift_instance_id": string,"shift_name": string,"starts_at": string
            }[]
                           },
"get_wash_group_pace":
{ Args: { "p_plant_id": string,"p_production_date"?: string }; Returns: {
              "backlog_loads_approx": number,"color_hex": string,"color_hex_2": string,"estimate_age_minutes": number,"estimate_entered_at": string,"estimate_freshness": string,"estimate_loads": number,"estimate_qty": number,"estimate_unit": "load"|"basket"|"bin"|"piece"|"pack","last_load_at": string,"loads_run": number,"production_date": string,"queue_items_without_load_count": number,"queue_loads_remaining": number,"queue_open_items": number,"rewash_loads": number,"server_time": string,"ships_next_morning": boolean,"sort_order": number,"standard_loads": number,"standard_loads_since_estimate": number,"wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": Json
            }[]
                           },
"get_washroom_board":
{ Args: { "p_area_id": string }; Returns: {
              "cycle_id": string,"cycle_minutes": number,"down_reason": string,"down_reason_code": string,"down_reason_label_i18n": Json,"down_since": string,"expected_end_at": string,"formula_external_no": string,"formula_name": string,"is_down": boolean,"is_rewash": boolean,"load_factor": number,"machine_id": string,"machine_name": string,"minutes_ready": number,"minutes_since_start": number,"next_is_assigned": boolean,"next_is_rewash": boolean,"next_is_rush": boolean,"next_item_name": string,"next_item_name_i18n": Json,"next_item_type_id": string,"next_loads_remaining": number,"next_qty": number,"next_queue_item_id": string,"next_unit": "load"|"basket"|"bin"|"piece"|"pack","next_version": number,"next_wash_group_color_hex": string,"next_wash_group_color_hex_2": string,"next_wash_group_id": string,"next_wash_group_name": string,"next_wash_group_name_i18n": Json,"queue_item_id": string,"server_time": string,"started_at": string,"status": string,"wash_formula_id": string,"wash_group_color_hex": string,"wash_group_color_hex_2": string,"wash_group_id": string,"wash_group_name": string,"wash_group_name_i18n": Json
            }[]
                           },
"mark_push_alert_delivered":
{ Args: { "p_alert_id": string,"p_recipients": (string)[] }; Returns: boolean
                           },
"mark_route_loaded":
{ Args: { "p_client_id": string,"p_load_date": string,"p_loaded"?: boolean,"p_route_id": string }; Returns: Database["public"]['CompositeTypes']["route_load_result"]
                          SetofOptions: {
        from: "*"
        to: "route_load_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_customer_delivery":
{ Args: { "p_client_id": string,"p_customer_id": string,"p_entered_at"?: string,"p_lines": Json,"p_note"?: string,"p_plant_id": string,"p_staff_session_id"?: string }; Returns: Database["public"]['CompositeTypes']["customer_delivery_result"]
                          SetofOptions: {
        from: "*"
        to: "customer_delivery_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_finished_goods":
{ Args: { "p_area_id"?: string,"p_client_id": string,"p_item_type_id": string,"p_loose_pieces": number,"p_note"?: string,"p_occurred_at"?: string,"p_pack_size_used"?: number,"p_packs": number,"p_queue_item_id"?: string,"p_shift_choice"?: string,"p_staff_session_id"?: string,"p_station_id"?: string }; Returns: Database["public"]['CompositeTypes']["finished_goods_result"]
                          SetofOptions: {
        from: "*"
        to: "finished_goods_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_soil_estimate":
{ Args: { "p_client_id": string,"p_entered_at"?: string,"p_note"?: string,"p_qty": number,"p_staff_session_id"?: string,"p_unit": "load"|"basket"|"bin"|"piece"|"pack","p_wash_group_id": string }; Returns: {
              "client_id": string,
"entered_at": string,
"entered_by": string,
"id": string,
"note": string | null,
"org_id": string,
"plant_id": string,
"qty": number,
"recorded_at": string | null,
"staff_id": string | null,
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "soil_estimates"
        isOneToOne: true
        isSetofReturn: false
      } },
"register_shared_device":
{ Args: { "p_label": string,"p_plant_id": string }; Returns: {
              "id": string,"token": string
            }[]
                           },
"remove_push_subscription":
{ Args: { "p_endpoint": string }; Returns: boolean
                           },
"reorder_queue_item":
{ Args: { "p_after_id"?: string,"p_expected_version": number,"p_id": string }; Returns: {
              "area_id": string,
"assigned_machine_id": string | null,
"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,
"client_id": string,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string | null,
"from_estimate": boolean,
"id": string,
"is_rewash": boolean,
"is_rush": boolean,
"item_type_id": string | null,
"loads_started": number,
"note": string | null,
"org_id": string,
"plant_id": string,
"position": number,
"qty": number,
"started_at": string | null,
"status": "queued"|"in_progress"|"done"|"cancelled",
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"updated_at": string,
"updated_by": string | null,
"updated_by_staff_id": string | null,
"version": number,
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "queue_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"review_task":
{ Args: { "p_task_id": string }; Returns: Database["public"]['CompositeTypes']["task_result"]
                          SetofOptions: {
        from: "*"
        to: "task_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"revoke_shared_device":
{ Args: { "p_id": string }; Returns: boolean
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_plant_id": string,"p_user_agent"?: string }; Returns: undefined
                           },
"set_alert_level":
{ Args: { "p_kind": string,"p_level": string,"p_membership_id": string }; Returns: {
              "alert_levels": NonNullable<Json>,
"can_edit_load_factors": boolean,
"can_enter_load_out": boolean,
"can_manage_staff": boolean,
"created_at": string,
"id": string,
"notify_machine_down": boolean,
"notify_washer_idle": boolean,
"org_id": string,
"plant_id": string | null,
"revoked_at": string | null,
"role": "owner"|"manager"|"lead"|"viewer"|"display",
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "memberships"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_alert_recipient":
{ Args: { "p_membership_id": string,"p_notify": boolean }; Returns: {
              "alert_levels": NonNullable<Json>,
"can_edit_load_factors": boolean,
"can_enter_load_out": boolean,
"can_manage_staff": boolean,
"created_at": string,
"id": string,
"notify_machine_down": boolean,
"notify_washer_idle": boolean,
"org_id": string,
"plant_id": string | null,
"revoked_at": string | null,
"role": "owner"|"manager"|"lead"|"viewer"|"display",
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "memberships"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_load_out_line":
{ Args: { "p_item_type_id"?: string,"p_load_date": string,"p_plant_id": string,"p_qty": number,"p_route_id": string,"p_special_text"?: string }; Returns: {
              "created_at": string,
"entered_by": string | null,
"id": string,
"item_type_id": string | null,
"load_date": string,
"org_id": string,
"plant_id": string,
"qty": number,
"route_id": string,
"special_text": string | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "load_out_lines"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_machine_status":
{ Args: { "p_client_id": string,"p_machine_id": string,"p_reason"?: string,"p_reason_code"?: string,"p_status": "down"|"up" }; Returns: Database["public"]['CompositeTypes']["machine_status_result"]
                          SetofOptions: {
        from: "*"
        to: "machine_status_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_queue_item_status":
{ Args: { "p_expected_version": number,"p_id": string,"p_status": "queued"|"in_progress"|"done"|"cancelled" }; Returns: {
              "area_id": string,
"assigned_machine_id": string | null,
"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,
"client_id": string,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string | null,
"from_estimate": boolean,
"id": string,
"is_rewash": boolean,
"is_rush": boolean,
"item_type_id": string | null,
"loads_started": number,
"note": string | null,
"org_id": string,
"plant_id": string,
"position": number,
"qty": number,
"started_at": string | null,
"status": "queued"|"in_progress"|"done"|"cancelled",
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"updated_at": string,
"updated_by": string | null,
"updated_by_staff_id": string | null,
"version": number,
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "queue_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_shift_skipped":
{ Args: { "p_shift_instance_id": string,"p_skipped": boolean }; Returns: {
              "area_id": string,
"business_date": string,
"ends_at": string,
"id": string,
"org_id": string,
"plant_id": string,
"production_date": string,
"shift_id": string,
"skipped_at": string | null,
"starts_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "shift_instances"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_staff_pin":
{ Args: { "p_pin": string,"p_staff_id": string }; Returns: undefined
                           },
"set_user_language":
{ Args: { "p_language": string,"p_plant_id": string,"p_user_id": string }; Returns: {
              "language": string,"user_id": string
            }[]
                           },
"set_washer_idle_alert":
{ Args: { "p_membership_id": string,"p_notify": boolean }; Returns: {
              "alert_levels": NonNullable<Json>,
"can_edit_load_factors": boolean,
"can_enter_load_out": boolean,
"can_manage_staff": boolean,
"created_at": string,
"id": string,
"notify_machine_down": boolean,
"notify_washer_idle": boolean,
"org_id": string,
"plant_id": string | null,
"revoked_at": string | null,
"role": "owner"|"manager"|"lead"|"viewer"|"display",
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "memberships"
        isOneToOne: true
        isSetofReturn: false
      } },
"shared_device_login":
{ Args: { "p_member_id": string,"p_token": string }; Returns: string
                           },
"shared_device_people":
{ Args: { "p_token": string }; Returns: {
              "display_name": string,"member_id": string
            }[]
                           },
"sign_in_account_state":
{ Args: { "p_login": string }; Returns: {
              "legacy_password": boolean
            }[]
                           },
"sign_in_begin":
{ Args: { "p_ip"?: string,"p_login": string }; Returns: {
              "allowed": boolean,"retry_after_seconds": number
            }[]
                           },
"sign_in_failed":
{ Args: { "p_ip"?: string,"p_login": string }; Returns: {
              "locked": boolean,"retry_after_seconds": number
            }[]
                           },
"sign_in_lock_status":
{ Args: { "p_logins": (string)[] }; Returns: {
              "locked_until": string,"login": string
            }[]
                           },
"sign_in_succeeded":
{ Args: { "p_ip"?: string,"p_login": string }; Returns: undefined
                           },
"sign_in_unlock":
{ Args: { "p_login": string }; Returns: boolean
                           },
"start_staff_session":
{ Args: { "p_pin": string,"p_staff_id": string }; Returns: Database["public"]['CompositeTypes']["staff_session_result"]
                          SetofOptions: {
        from: "*"
        to: "staff_session_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_washer_load":
{ Args: { "p_client_id": string,"p_confirm_running"?: boolean,"p_machine_id": string,"p_off_queue_reason"?: string,"p_queue_item_id"?: string,"p_tapped_at"?: string,"p_wash_group_id"?: string }; Returns: Database["public"]['CompositeTypes']["washer_load_result"]
                          SetofOptions: {
        from: "*"
        to: "washer_load_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"undo_washer_load":
{ Args: { "p_cycle_id": string,"p_reason"?: string }; Returns: Database["public"]['CompositeTypes']["washer_load_result"]
                          SetofOptions: {
        from: "*"
        to: "washer_load_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_queue_item":
{ Args: { "p_assigned_machine_id"?: string,"p_expected_version": number,"p_id": string,"p_is_rewash": boolean,"p_is_rush": boolean,"p_note"?: string,"p_qty": number,"p_unit": "load"|"basket"|"bin"|"piece"|"pack" }; Returns: {
              "area_id": string,
"assigned_machine_id": string | null,
"assigned_machine_kind": "washer"|"dryer"|"ironer"|"folder"|"wrapper"|"utility"|"other" | null,
"client_id": string,
"completed_at": string | null,
"created_at": string,
"created_by": string,
"customer_id": string | null,
"from_estimate": boolean,
"id": string,
"is_rewash": boolean,
"is_rush": boolean,
"item_type_id": string | null,
"loads_started": number,
"note": string | null,
"org_id": string,
"plant_id": string,
"position": number,
"qty": number,
"started_at": string | null,
"status": "queued"|"in_progress"|"done"|"cancelled",
"unit": "load"|"basket"|"bin"|"piece"|"pack",
"updated_at": string,
"updated_by": string | null,
"updated_by_staff_id": string | null,
"version": number,
"wash_group_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "queue_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"void_customer_delivery":
{ Args: { "p_delivery_id": string,"p_reason": string }; Returns: Database["public"]['CompositeTypes']["customer_delivery_void_result"]
                          SetofOptions: {
        from: "*"
        to: "customer_delivery_void_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"void_finished_goods":
{ Args: { "p_id": string,"p_reason": string }; Returns: Database["public"]['CompositeTypes']["finished_goods_result"]
                          SetofOptions: {
        from: "*"
        to: "finished_goods_result"
        isOneToOne: true
        isSetofReturn: false
      } },
"void_washer_load":
{ Args: { "p_cycle_id": string,"p_reason": string }; Returns: Database["public"]['CompositeTypes']["washer_load_result"]
                          SetofOptions: {
        from: "*"
        to: "washer_load_result"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            "customer_delivery_result": {
                        "delivery_id": string | null,"queue_item_ids": (string)[] | null,"duplicate": boolean | null
                      },"customer_delivery_void_result": {
                        "delivery_id": string | null,"voided_at": string | null,"cancelled_item_ids": (string)[] | null,"kept_items": Json | null,"duplicate": boolean | null
                      },"finished_goods_result": {
                        "id": string | null,"item_type_id": string | null,"wash_group_id": string | null,"area_id": string | null,"station_id": string | null,"queue_item_id": string | null,"packs": number | null,"pack_size_used": number | null,"loose_pieces": number | null,"pieces": number | null,"occurred_at": string | null,"shift_instance_id": string | null,"production_date": string | null,"staff_id": string | null,"voided_at": string | null,"void_reason": string | null,"warning": string | null,"duplicate": boolean | null
                      },"machine_status_result": {
                        "event_id": string | null,"machine_id": string | null,"status": "down"|"up" | null,"reason": string | null,"since": string | null,"changed": boolean | null,"reason_code": string | null
                      },"pairing_code_result": {
                        "code": string | null,"expires_at": string | null
                      },"route_load_result": {
                        "event_id": string | null,"route_id": string | null,"load_date": string | null,"loaded": boolean | null,"since": string | null,"changed": boolean | null
                      },"staff_session_result": {
                        "staff_session_id": string | null,"error": string | null,"locked_until": string | null,"expires_at": string | null
                      },"task_result": {
                        "task_id": string | null,"plant_id": string | null,"body": string | null,"to_on_duty": boolean | null,"assignee_user_ids": (string)[] | null,"created_at": string | null,"done_at": string | null,"done_note": string | null,"duplicate": boolean | null,"reviewed_at": string | null,"awaiting_review": boolean | null,"created_by_name": string | null,"done_by_name": string | null,"reviewed_by_name": string | null,"sent_to_owner_fallback": boolean | null
                      },"washer_load_result": {
                        "cycle_id": string | null,"machine_id": string | null,"area_id": string | null,"wash_group_id": string | null,"wash_formula_id": string | null,"queue_item_id": string | null,"is_rewash": boolean | null,"started_at": string | null,"expected_end_at": string | null,"shift_instance_id": string | null,"production_date": string | null,"voided_at": string | null,"queue_status": "queued"|"in_progress"|"done"|"cancelled" | null,"queue_version": number | null,"loads_started": number | null,"loads_needed": number | null,"duplicate": boolean | null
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
