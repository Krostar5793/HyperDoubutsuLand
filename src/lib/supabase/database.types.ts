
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
            "Area_Bosses": {
                  Row: {
                    "area_id": number,"level": number,"lines": Json | null,"pattern": Json | null,"skill_ids": (number)[] | null,"slot": number,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"level"?: number,"lines"?: Json | null,"pattern"?: Json | null,"skill_ids"?: (number)[] | null,"slot": number,"species_id": number
                  }
                  Update: {
                    "area_id"?: number,"level"?: number,"lines"?: Json | null,"pattern"?: Json | null,"skill_ids"?: (number)[] | null,"slot"?: number,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Bosses_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Bosses_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Encounters": {
                  Row: {
                    "area_id": number,"id": number,"max_level": number,"min_level": number,"species_id": number,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"id"?: number,"max_level"?: number,"min_level"?: number,"species_id": number,"weight"?: number
                  }
                  Update: {
                    "area_id"?: number,"id"?: number,"max_level"?: number,"min_level"?: number,"species_id"?: number,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Encounters_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Encounters_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Event_Encounters": {
                  Row: {
                    "area_id": number,"id": number,"max_level": number,"min_level": number,"species_id": number,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"id"?: number,"max_level": number,"min_level": number,"species_id": number,"weight": number
                  }
                  Update: {
                    "area_id"?: number,"id"?: number,"max_level"?: number,"min_level"?: number,"species_id"?: number,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Event_Encounters_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Event_Encounters_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Event_Loot": {
                  Row: {
                    "area_id": number,"currency_code": string | null,"difficulty": number,"id": number,"item_id": number | null,"kind": string,"max_quantity": number,"min_quantity": number,"route_id": number | null,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"currency_code"?: string | null,"difficulty"?: number,"id"?: number,"item_id"?: number | null,"kind": string,"max_quantity": number,"min_quantity": number,"route_id"?: number | null,"weight": number
                  }
                  Update: {
                    "area_id"?: number,"currency_code"?: string | null,"difficulty"?: number,"id"?: number,"item_id"?: number | null,"kind"?: string,"max_quantity"?: number,"min_quantity"?: number,"route_id"?: number | null,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Event_Loot_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Event_Loot_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Area_Event_Loot_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Event_Loot_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "Area_Routes"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Loot": {
                  Row: {
                    "area_id": number,"currency_code": string | null,"id": number,"item_id": number | null,"max_quantity": number,"min_quantity": number,"source": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"currency_code"?: string | null,"id"?: number,"item_id"?: number | null,"max_quantity"?: number,"min_quantity"?: number,"source": string,"weight"?: number
                  }
                  Update: {
                    "area_id"?: number,"currency_code"?: string | null,"id"?: number,"item_id"?: number | null,"max_quantity"?: number,"min_quantity"?: number,"source"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Loot_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Loot_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Area_Loot_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Routes": {
                  Row: {
                    "area_id": number,"description": string,"events": NonNullable<Json>,"id": number,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"description"?: string,"events"?: NonNullable<Json>,"id"?: number,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "area_id"?: number,"description"?: string,"events"?: NonNullable<Json>,"id"?: number,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Routes_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Scenes": {
                  Row: {
                    "area_id": number,"id": number,"once": boolean,"position": number | null,"scene_id": number,"sort_order": number,"timing": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"id"?: number,"once"?: boolean,"position"?: number | null,"scene_id": number,"sort_order"?: number,"timing": string
                  }
                  Update: {
                    "area_id"?: number,"id"?: number,"once"?: boolean,"position"?: number | null,"scene_id"?: number,"sort_order"?: number,"timing"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Scenes_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Area_Scenes_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "Scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"Area_Squares": {
                  Row: {
                    "area_id": number,"chest_rate": number,"choice_rate": number,"item_rate": number,"monster_rate": number,"position": number
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"chest_rate"?: number,"choice_rate"?: number,"item_rate"?: number,"monster_rate"?: number,"position": number
                  }
                  Update: {
                    "area_id"?: number,"chest_rate"?: number,"choice_rate"?: number,"item_rate"?: number,"monster_rate"?: number,"position"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Area_Squares_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    }
                  ]
                },"Areas": {
                  Row: {
                    "challenge_turns": number | null,"chapter_id": number | null,"clear_amount": number,"clear_currency_code": string,"description": string | null,"event_id": number | null,"fishing_miss_rate": number,"gathering_miss_rate": number,"id": number,"image_path": string | null,"is_active": boolean,"is_tutorial": boolean,"kind": string,"max_enemies": number,"min_enemies": number,"name": string,"route_choices": number,"sort_order": number,"weekdays": (number)[] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_turns"?: number | null,"chapter_id"?: number | null,"clear_amount"?: number,"clear_currency_code"?: string,"description"?: string | null,"event_id"?: number | null,"fishing_miss_rate"?: number,"gathering_miss_rate"?: number,"id"?: number,"image_path"?: string | null,"is_active"?: boolean,"is_tutorial"?: boolean,"kind"?: string,"max_enemies"?: number,"min_enemies"?: number,"name": string,"route_choices"?: number,"sort_order"?: number,"weekdays"?: (number)[] | null
                  }
                  Update: {
                    "challenge_turns"?: number | null,"chapter_id"?: number | null,"clear_amount"?: number,"clear_currency_code"?: string,"description"?: string | null,"event_id"?: number | null,"fishing_miss_rate"?: number,"gathering_miss_rate"?: number,"id"?: number,"image_path"?: string | null,"is_active"?: boolean,"is_tutorial"?: boolean,"kind"?: string,"max_enemies"?: number,"min_enemies"?: number,"name"?: string,"route_choices"?: number,"sort_order"?: number,"weekdays"?: (number)[] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Areas_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "Story_Chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Areas_clear_currency_code_fkey"
      columns: ["clear_currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Areas_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "Events"
      referencedColumns: ["id"]
    }
                  ]
                },"Arena_Commands": {
                  Row: {
                    "commands": NonNullable<Json>,"match_id": string,"side": string,"turn": number
                  }
                  ComputedFields: never
                  Insert: {
                    "commands"?: NonNullable<Json>,"match_id": string,"side": string,"turn": number
                  }
                  Update: {
                    "commands"?: NonNullable<Json>,"match_id"?: string,"side"?: string,"turn"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Arena_Commands_match_id_fkey"
      columns: ["match_id"]
isOneToOne: false
      referencedRelation: "Arena_Matches"
      referencedColumns: ["id"]
    }
                  ]
                },"Arena_Daily_Rewards": {
                  Row: {
                    "count": number,"day": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"day": string,"owner_id": string
                  }
                  Update: {
                    "count"?: number,"day"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Arena_Entries": {
                  Row: {
                    "listed": boolean,"owner_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "listed"?: boolean,"owner_id": string,"updated_at"?: string
                  }
                  Update: {
                    "listed"?: boolean,"owner_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Arena_Matches": {
                  Row: {
                    "code": string | null,"created_at": string,"end_reason": string | null,"guest_id": string | null,"guest_name": string | null,"guest_ready": boolean,"guest_timeouts": number,"host_id": string,"host_name": string,"host_ready": boolean,"host_timeouts": number,"id": string,"mode": string,"opponent_id": string | null,"opponent_party_id": number | null,"result": Json | null,"state": Json | null,"status": string,"turn": number,"turn_deadline": string | null,"updated_at": string,"winner_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"end_reason"?: string | null,"guest_id"?: string | null,"guest_name"?: string | null,"guest_ready"?: boolean,"guest_timeouts"?: number,"host_id": string,"host_name": string,"host_ready"?: boolean,"host_timeouts"?: number,"id"?: string,"mode"?: string,"opponent_id"?: string | null,"opponent_party_id"?: number | null,"result"?: Json | null,"state"?: Json | null,"status"?: string,"turn"?: number,"turn_deadline"?: string | null,"updated_at"?: string,"winner_id"?: string | null
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"end_reason"?: string | null,"guest_id"?: string | null,"guest_name"?: string | null,"guest_ready"?: boolean,"guest_timeouts"?: number,"host_id"?: string,"host_name"?: string,"host_ready"?: boolean,"host_timeouts"?: number,"id"?: string,"mode"?: string,"opponent_id"?: string | null,"opponent_party_id"?: number | null,"result"?: Json | null,"state"?: Json | null,"status"?: string,"turn"?: number,"turn_deadline"?: string | null,"updated_at"?: string,"winner_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Arena_Matches_opponent_party_id_fkey"
      columns: ["opponent_party_id"]
isOneToOne: false
      referencedRelation: "Arena_Saved_Parties"
      referencedColumns: ["id"]
    }
                  ]
                },"Arena_Party": {
                  Row: {
                    "monster_id": string,"owner_id": string,"slot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "monster_id": string,"owner_id": string,"slot": number
                  }
                  Update: {
                    "monster_id"?: string,"owner_id"?: string,"slot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Arena_Party_monster_id_fkey"
      columns: ["monster_id"]
isOneToOne: true
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    }
                  ]
                },"Arena_Ratings": {
                  Row: {
                    "draws": number,"losses": number,"owner_id": string,"rating": number,"updated_at": string,"wins": number
                  }
                  ComputedFields: never
                  Insert: {
                    "draws"?: number,"losses"?: number,"owner_id": string,"rating"?: number,"updated_at"?: string,"wins"?: number
                  }
                  Update: {
                    "draws"?: number,"losses"?: number,"owner_id"?: string,"rating"?: number,"updated_at"?: string,"wins"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Arena_Saved_Parties": {
                  Row: {
                    "created_at": string,"id": number,"listed": boolean,"listed_at": string | null,"name": string,"owner_id": string,"preview": Json | null,"slots": NonNullable<Json>,"snapshot": Json | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: number,"listed"?: boolean,"listed_at"?: string | null,"name": string,"owner_id": string,"preview"?: Json | null,"slots"?: NonNullable<Json>,"snapshot"?: Json | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: number,"listed"?: boolean,"listed_at"?: string | null,"name"?: string,"owner_id"?: string,"preview"?: Json | null,"slots"?: NonNullable<Json>,"snapshot"?: Json | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Arena_Settings": {
                  Row: {
                    "daily_reward_limit": number | null,"id": number,"reward_ghost": number,"reward_item_id": number | null,"reward_live": number
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_reward_limit"?: number | null,"id"?: number,"reward_ghost"?: number,"reward_item_id"?: number | null,"reward_live"?: number
                  }
                  Update: {
                    "daily_reward_limit"?: number | null,"id"?: number,"reward_ghost"?: number,"reward_item_id"?: number | null,"reward_live"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Arena_Settings_reward_item_id_fkey"
      columns: ["reward_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Arena_Shop_Items": {
                  Row: {
                    "cost_item_id": number,"cost_quantity": number,"equipment_id": number | null,"id": number,"item_id": number | null,"monster_level": number,"sort_order": number,"species_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_item_id": number,"cost_quantity": number,"equipment_id"?: number | null,"id"?: never,"item_id"?: number | null,"monster_level"?: number,"sort_order"?: number,"species_id"?: number | null
                  }
                  Update: {
                    "cost_item_id"?: number,"cost_quantity"?: number,"equipment_id"?: number | null,"id"?: never,"item_id"?: number | null,"monster_level"?: number,"sort_order"?: number,"species_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Arena_Shop_Items_cost_item_id_fkey"
      columns: ["cost_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Arena_Shop_Items_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Arena_Shop_Items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Arena_Shop_Items_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Battle_Settings": {
                  Row: {
                    "damage_rate": number,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "damage_rate"?: number,"id"?: number
                  }
                  Update: {
                    "damage_rate"?: number,"id"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Battles": {
                  Row: {
                    "created_at": string,"expedition_id": string,"id": string,"owner_id": string,"state": NonNullable<Json>,"status": string,"turn": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expedition_id": string,"id"?: string,"owner_id": string,"state": NonNullable<Json>,"status"?: string,"turn"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"expedition_id"?: string,"id"?: string,"owner_id"?: string,"state"?: NonNullable<Json>,"status"?: string,"turn"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Battles_expedition_id_fkey"
      columns: ["expedition_id"]
isOneToOne: false
      referencedRelation: "Expeditions"
      referencedColumns: ["id"]
    }
                  ]
                },"Black_Market_Items": {
                  Row: {
                    "daily_limit": number | null,"equipment_id": number | null,"fixed": boolean,"id": number,"item_id": number | null,"monster_level": number,"price": number,"sort_order": number,"species_id": number | null,"weekdays": (number)[],"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_limit"?: number | null,"equipment_id"?: number | null,"fixed"?: boolean,"id"?: never,"item_id"?: number | null,"monster_level"?: number,"price": number,"sort_order"?: number,"species_id"?: number | null,"weekdays"?: (number)[],"weight"?: number
                  }
                  Update: {
                    "daily_limit"?: number | null,"equipment_id"?: number | null,"fixed"?: boolean,"id"?: never,"item_id"?: number | null,"monster_level"?: number,"price"?: number,"sort_order"?: number,"species_id"?: number | null,"weekdays"?: (number)[],"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Black_Market_Items_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Black_Market_Items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Black_Market_Items_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Black_Market_Settings": {
                  Row: {
                    "id": number,"slots": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"slots"?: number
                  }
                  Update: {
                    "id"?: number,"slots"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Challenge_Scores": {
                  Row: {
                    "achieved_at": string,"area_id": number,"damage": number,"owner_id": string,"party": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "achieved_at"?: string,"area_id": number,"damage": number,"owner_id": string,"party"?: NonNullable<Json>
                  }
                  Update: {
                    "achieved_at"?: string,"area_id"?: number,"damage"?: number,"owner_id"?: string,"party"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "Challenge_Scores_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Challenge_Scores_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"Character_Portraits": {
                  Row: {
                    "character_id": number,"id": number,"image_path": string | null,"label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "character_id": number,"id"?: number,"image_path"?: string | null,"label"?: string,"sort_order"?: number
                  }
                  Update: {
                    "character_id"?: number,"id"?: number,"image_path"?: string | null,"label"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Character_Portraits_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "Characters"
      referencedColumns: ["id"]
    }
                  ]
                },"Characters": {
                  Row: {
                    "id": number,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "id"?: number,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Currencies": {
                  Row: {
                    "code": string,"name": string,"short_name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"name": string,"short_name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"name"?: string,"short_name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Dish_Effects": {
                  Row: {
                    "chance": number | null,"effect_type": string,"element_id": number | null,"id": number,"item_id": number,"level": string | null,"max_count": number | null,"min_count": number | null,"mode": string,"skill_type_id": number | null,"sort_order": number,"stat": string | null,"status_effect_id": number | null,"target_category": string | null,"target_element_id": number | null,"target_skill_id": number | null,"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chance"?: number | null,"effect_type": string,"element_id"?: number | null,"id"?: never,"item_id": number,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_type_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Update: {
                    "chance"?: number | null,"effect_type"?: string,"element_id"?: number | null,"id"?: never,"item_id"?: number,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_type_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Dish_Effects_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Effects_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Effects_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Dish_Effects_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Effects_status_effect_id_fkey"
      columns: ["status_effect_id"]
isOneToOne: false
      referencedRelation: "Status_Effects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Effects_target_element_id_fkey"
      columns: ["target_element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Effects_target_skill_id_fkey"
      columns: ["target_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Dish_Ingredients": {
                  Row: {
                    "dish_item_id": number,"item_id": number,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "dish_item_id": number,"item_id": number,"quantity"?: number
                  }
                  Update: {
                    "dish_item_id"?: number,"item_id"?: number,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Dish_Ingredients_dish_item_id_fkey"
      columns: ["dish_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Dish_Ingredients_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Element_Matchups": {
                  Row: {
                    "attack_element_id": number,"defense_element_id": number,"level": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attack_element_id": number,"defense_element_id": number,"level": string
                  }
                  Update: {
                    "attack_element_id"?: number,"defense_element_id"?: number,"level"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Element_Matchups_attack_element_id_fkey"
      columns: ["attack_element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Element_Matchups_defense_element_id_fkey"
      columns: ["defense_element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Element_Matchups_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    }
                  ]
                },"Elements": {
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
                },"Equipment_Effects": {
                  Row: {
                    "chance": number | null,"effect_type": string,"element_id": number | null,"equipment_id": number,"id": number,"level": string | null,"max_count": number | null,"min_count": number | null,"mode": string,"skill_type_id": number | null,"sort_order": number,"stat": string | null,"status_effect_id": number | null,"target_category": string | null,"target_element_id": number | null,"target_skill_id": number | null,"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chance"?: number | null,"effect_type": string,"element_id"?: number | null,"equipment_id": number,"id"?: never,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_type_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Update: {
                    "chance"?: number | null,"effect_type"?: string,"element_id"?: number | null,"equipment_id"?: number,"id"?: never,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_type_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Equipment_Effects_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Effects_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Effects_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Equipment_Effects_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Effects_status_effect_id_fkey"
      columns: ["status_effect_id"]
isOneToOne: false
      referencedRelation: "Status_Effects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Effects_target_element_id_fkey"
      columns: ["target_element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Effects_target_skill_id_fkey"
      columns: ["target_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Equipment_Materials": {
                  Row: {
                    "equipment_id": number,"item_id": number,"purpose": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "equipment_id": number,"item_id": number,"purpose": string,"quantity": number
                  }
                  Update: {
                    "equipment_id"?: number,"item_id"?: number,"purpose"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Equipment_Materials_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Equipment_Materials_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Equipments": {
                  Row: {
                    "craft_cost": number | null,"description": string | null,"growth_per_level": number,"id": number,"image_path": string | null,"name": string,"sell_price": number | null,"upgrade_cost": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "craft_cost"?: number | null,"description"?: string | null,"growth_per_level"?: number,"id"?: number,"image_path"?: string | null,"name": string,"sell_price"?: number | null,"upgrade_cost"?: number | null
                  }
                  Update: {
                    "craft_cost"?: number | null,"description"?: string | null,"growth_per_level"?: number,"id"?: number,"image_path"?: string | null,"name"?: string,"sell_price"?: number | null,"upgrade_cost"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"Event_Exchanges": {
                  Row: {
                    "cost_item_id": number,"cost_quantity": number,"event_id": number,"id": number,"limit_per_player": number | null,"reward_id": number | null,"reward_kind": string,"reward_level": number | null,"reward_quantity": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_item_id": number,"cost_quantity": number,"event_id": number,"id"?: never,"limit_per_player"?: number | null,"reward_id"?: number | null,"reward_kind": string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number
                  }
                  Update: {
                    "cost_item_id"?: number,"cost_quantity"?: number,"event_id"?: number,"id"?: never,"limit_per_player"?: number | null,"reward_id"?: number | null,"reward_kind"?: string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Event_Exchanges_cost_item_id_fkey"
      columns: ["cost_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Event_Exchanges_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "Events"
      referencedColumns: ["id"]
    }
                  ]
                },"Event_Mission_Rewards": {
                  Row: {
                    "id": number,"mission_id": number,"reward_id": number | null,"reward_kind": string,"reward_level": number | null,"reward_quantity": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"mission_id": number,"reward_id"?: number | null,"reward_kind": string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number
                  }
                  Update: {
                    "id"?: never,"mission_id"?: number,"reward_id"?: number | null,"reward_kind"?: string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Event_Mission_Rewards_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "Event_Missions"
      referencedColumns: ["id"]
    }
                  ]
                },"Event_Missions": {
                  Row: {
                    "area_id": number | null,"area_scope": string,"event_id": number,"id": number,"item_id": number | null,"kind": string,"metric": string,"prereq_mission_id": number | null,"sort_order": number,"target": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id"?: number | null,"area_scope"?: string,"event_id": number,"id"?: never,"item_id"?: number | null,"kind": string,"metric": string,"prereq_mission_id"?: number | null,"sort_order"?: number,"target": number,"title": string
                  }
                  Update: {
                    "area_id"?: number | null,"area_scope"?: string,"event_id"?: number,"id"?: never,"item_id"?: number | null,"kind"?: string,"metric"?: string,"prereq_mission_id"?: number | null,"sort_order"?: number,"target"?: number,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Event_Missions_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Event_Missions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "Events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Event_Missions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Event_Missions_prereq_mission_id_fkey"
      columns: ["prereq_mission_id"]
isOneToOne: false
      referencedRelation: "Event_Missions"
      referencedColumns: ["id"]
    }
                  ]
                },"Event_Raids": {
                  Row: {
                    "area_id": number,"damage_total": number,"defeated_at": string | null,"event_id": number,"hp": number,"id": number,"name": string,"sort_order": number,"starts_at": string | null,"raid_open": boolean | null
                  }
                  ComputedFields: "raid_open"
                  Insert: {
                    "area_id": number,"damage_total"?: number,"defeated_at"?: string | null,"event_id": number,"hp": number,"id"?: never,"name": string,"sort_order"?: number,"starts_at"?: string | null
                  }
                  Update: {
                    "area_id"?: number,"damage_total"?: number,"defeated_at"?: string | null,"event_id"?: number,"hp"?: number,"id"?: never,"name"?: string,"sort_order"?: number,"starts_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Event_Raids_area_id_fkey"
      columns: ["area_id"]
isOneToOne: true
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Event_Raids_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "Events"
      referencedColumns: ["id"]
    }
                  ]
                },"Events": {
                  Row: {
                    "announce_at": string | null,"banner_path": string | null,"created_at": string,"description": string,"ends_at": string,"id": number,"name": string,"sort_order": number,"starts_at": string,"summary": string,"wiki_page_id": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "announce_at"?: string | null,"banner_path"?: string | null,"created_at"?: string,"description"?: string,"ends_at": string,"id"?: never,"name": string,"sort_order"?: number,"starts_at": string,"summary"?: string,"wiki_page_id"?: number | null
                  }
                  Update: {
                    "announce_at"?: string | null,"banner_path"?: string | null,"created_at"?: string,"description"?: string,"ends_at"?: string,"id"?: never,"name"?: string,"sort_order"?: number,"starts_at"?: string,"summary"?: string,"wiki_page_id"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Events_wiki_page_id_fkey"
      columns: ["wiki_page_id"]
isOneToOne: false
      referencedRelation: "Wiki_Pages"
      referencedColumns: ["id"]
    }
                  ]
                },"Expedition_Fishing": {
                  Row: {
                    "at": number,"created_at": string,"data": NonNullable<Json>,"expedition_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": number,"created_at"?: string,"data": NonNullable<Json>,"expedition_id": string
                  }
                  Update: {
                    "at"?: number,"created_at"?: string,"data"?: NonNullable<Json>,"expedition_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Expedition_Fishing_expedition_id_fkey"
      columns: ["expedition_id"]
isOneToOne: true
      referencedRelation: "Expeditions"
      referencedColumns: ["id"]
    }
                  ]
                },"Expedition_Loot": {
                  Row: {
                    "currency_code": string | null,"expedition_id": string,"id": number,"item_id": number | null,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "currency_code"?: string | null,"expedition_id": string,"id"?: number,"item_id"?: number | null,"quantity": number
                  }
                  Update: {
                    "currency_code"?: string | null,"expedition_id"?: string,"id"?: number,"item_id"?: number | null,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Expedition_Loot_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Expedition_Loot_expedition_id_fkey"
      columns: ["expedition_id"]
isOneToOne: false
      referencedRelation: "Expeditions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Expedition_Loot_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Expeditions": {
                  Row: {
                    "area_id": number,"battle_id": string | null,"dish_item_id": number | null,"ended_at": string | null,"exp_multiplier": number,"id": string,"log": NonNullable<Json>,"owner_id": string,"party_state": NonNullable<Json>,"pending_choice": Json | null,"position": number,"skip_result": Json | null,"skipped": boolean,"started_at": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id": number,"battle_id"?: string | null,"dish_item_id"?: number | null,"ended_at"?: string | null,"exp_multiplier"?: number,"id"?: string,"log"?: NonNullable<Json>,"owner_id": string,"party_state"?: NonNullable<Json>,"pending_choice"?: Json | null,"position"?: number,"skip_result"?: Json | null,"skipped"?: boolean,"started_at"?: string,"status"?: string
                  }
                  Update: {
                    "area_id"?: number,"battle_id"?: string | null,"dish_item_id"?: number | null,"ended_at"?: string | null,"exp_multiplier"?: number,"id"?: string,"log"?: NonNullable<Json>,"owner_id"?: string,"party_state"?: NonNullable<Json>,"pending_choice"?: Json | null,"position"?: number,"skip_result"?: Json | null,"skipped"?: boolean,"started_at"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Expeditions_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Expeditions_battle_id_fkey"
      columns: ["battle_id"]
isOneToOne: false
      referencedRelation: "Battles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Expeditions_dish_item_id_fkey"
      columns: ["dish_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Fusion_Quad_Recipes": {
                  Row: {
                    "a1_species_id": number,"a2_species_id": number,"b1_species_id": number,"b2_species_id": number,"child_species_id": number,"id": number,"note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "a1_species_id": number,"a2_species_id": number,"b1_species_id": number,"b2_species_id": number,"child_species_id": number,"id"?: number,"note"?: string | null
                  }
                  Update: {
                    "a1_species_id"?: number,"a2_species_id"?: number,"b1_species_id"?: number,"b2_species_id"?: number,"child_species_id"?: number,"id"?: number,"note"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Fusion_Quad_Recipes_a1_species_id_fkey"
      columns: ["a1_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Quad_Recipes_a2_species_id_fkey"
      columns: ["a2_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Quad_Recipes_b1_species_id_fkey"
      columns: ["b1_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Quad_Recipes_b2_species_id_fkey"
      columns: ["b2_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Quad_Recipes_child_species_id_fkey"
      columns: ["child_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Fusion_Recipes": {
                  Row: {
                    "child_species_id": number,"id": number,"note": string | null,"parent_a_species_id": number,"parent_b_species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "child_species_id": number,"id"?: number,"note"?: string | null,"parent_a_species_id": number,"parent_b_species_id": number
                  }
                  Update: {
                    "child_species_id"?: number,"id"?: number,"note"?: string | null,"parent_a_species_id"?: number,"parent_b_species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Fusion_Recipes_child_species_id_fkey"
      columns: ["child_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Recipes_parent_a_species_id_fkey"
      columns: ["parent_a_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Fusion_Recipes_parent_b_species_id_fkey"
      columns: ["parent_b_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Game_Texts": {
                  Row: {
                    "key": string,"updated_at": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": string
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Guide_Pages": {
                  Row: {
                    "body": string,"key": string,"show_in_help": boolean,"sort_order": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"key": string,"show_in_help"?: boolean,"sort_order"?: number,"title": string
                  }
                  Update: {
                    "body"?: string,"key"?: string,"show_in_help"?: boolean,"sort_order"?: number,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"House_Settings": {
                  Row: {
                    "daycare_minutes": number,"daycare_slots": number,"hatchery_slots": number,"id": number,"species_egg_image_path": string | null,"species_egg_minutes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "daycare_minutes"?: number,"daycare_slots"?: number,"hatchery_slots"?: number,"id"?: number,"species_egg_image_path"?: string | null,"species_egg_minutes"?: number
                  }
                  Update: {
                    "daycare_minutes"?: number,"daycare_slots"?: number,"hatchery_slots"?: number,"id"?: number,"species_egg_image_path"?: string | null,"species_egg_minutes"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Items": {
                  Row: {
                    "description": string | null,"dish_recruit_percent": number,"effect_mode": string,"effect_stages": number | null,"effect_stat": string | null,"effect_target": string,"effect_turns": number | null,"effect_type": string,"effect_value": number | null,"egg_hatch_minutes": number,"egg_level": number,"egg_rank": string | null,"egg_species_id": number | null,"event_id": number | null,"id": number,"image_path": string | null,"learn_skill_id": number | null,"name": string,"seed_crop_item_id": number | null,"seed_grow_minutes": number | null,"seed_max_quantity": number | null,"seed_min_quantity": number | null,"seed_return_max": number,"seed_return_min": number,"sell_price": number | null,"usable_in_battle": boolean,"usable_in_explore": boolean,"usable_in_field": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string | null,"dish_recruit_percent"?: number,"effect_mode"?: string,"effect_stages"?: number | null,"effect_stat"?: string | null,"effect_target"?: string,"effect_turns"?: number | null,"effect_type"?: string,"effect_value"?: number | null,"egg_hatch_minutes"?: number,"egg_level"?: number,"egg_rank"?: string | null,"egg_species_id"?: number | null,"event_id"?: number | null,"id"?: number,"image_path"?: string | null,"learn_skill_id"?: number | null,"name": string,"seed_crop_item_id"?: number | null,"seed_grow_minutes"?: number | null,"seed_max_quantity"?: number | null,"seed_min_quantity"?: number | null,"seed_return_max"?: number,"seed_return_min"?: number,"sell_price"?: number | null,"usable_in_battle"?: boolean,"usable_in_explore"?: boolean,"usable_in_field"?: boolean
                  }
                  Update: {
                    "description"?: string | null,"dish_recruit_percent"?: number,"effect_mode"?: string,"effect_stages"?: number | null,"effect_stat"?: string | null,"effect_target"?: string,"effect_turns"?: number | null,"effect_type"?: string,"effect_value"?: number | null,"egg_hatch_minutes"?: number,"egg_level"?: number,"egg_rank"?: string | null,"egg_species_id"?: number | null,"event_id"?: number | null,"id"?: number,"image_path"?: string | null,"learn_skill_id"?: number | null,"name"?: string,"seed_crop_item_id"?: number | null,"seed_grow_minutes"?: number | null,"seed_max_quantity"?: number | null,"seed_min_quantity"?: number | null,"seed_return_max"?: number,"seed_return_min"?: number,"sell_price"?: number | null,"usable_in_battle"?: boolean,"usable_in_explore"?: boolean,"usable_in_field"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "Items_egg_rank_fkey"
      columns: ["egg_rank"]
isOneToOne: false
      referencedRelation: "Ranks"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Items_egg_species_id_fkey"
      columns: ["egg_species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Items_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "Events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Items_learn_skill_id_fkey"
      columns: ["learn_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Items_seed_crop_item_id_fkey"
      columns: ["seed_crop_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Monster_Dice_Tables": {
                  Row: {
                    "face": number,"monster_id": string,"result_skill_id": number,"skill_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "face": number,"monster_id": string,"result_skill_id": number,"skill_id": number
                  }
                  Update: {
                    "face"?: number,"monster_id"?: string,"result_skill_id"?: number,"skill_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Monster_Dice_Tables_monster_id_fkey"
      columns: ["monster_id"]
isOneToOne: false
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Monster_Dice_Tables_result_skill_id_fkey"
      columns: ["result_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Monster_Dice_Tables_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Monster_Skills": {
                  Row: {
                    "monster_id": string,"skill_id": number,"slot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "monster_id": string,"skill_id": number,"slot": number
                  }
                  Update: {
                    "monster_id"?: string,"skill_id"?: number,"slot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Monster_Skills_monster_id_fkey"
      columns: ["monster_id"]
isOneToOne: false
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Monster_Skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Monster_Species": {
                  Row: {
                    "atk": number | null,"def": number | null,"description": string | null,"element_id": number | null,"exp_multiplier": number,"fusion_selectable": boolean,"hp": number | null,"id": number,"image_path": string | null,"int": number | null,"mp": number | null,"name": string,"rank": string | null,"size": number | null,"spd": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "atk"?: number | null,"def"?: number | null,"description"?: string | null,"element_id"?: number | null,"exp_multiplier"?: number,"fusion_selectable"?: boolean,"hp"?: number | null,"id"?: number,"image_path"?: string | null,"int"?: number | null,"mp"?: number | null,"name": string,"rank"?: string | null,"size"?: number | null,"spd"?: number | null
                  }
                  Update: {
                    "atk"?: number | null,"def"?: number | null,"description"?: string | null,"element_id"?: number | null,"exp_multiplier"?: number,"fusion_selectable"?: boolean,"hp"?: number | null,"id"?: number,"image_path"?: string | null,"int"?: number | null,"mp"?: number | null,"name"?: string,"rank"?: string | null,"size"?: number | null,"spd"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Monster_Species_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Monster_Species_rank_fkey"
      columns: ["rank"]
isOneToOne: false
      referencedRelation: "Ranks"
      referencedColumns: ["code"]
    }
                  ]
                },"Party_Presets": {
                  Row: {
                    "created_at": string,"id": number,"name": string,"owner_id": string,"slots": NonNullable<Json>,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: number,"name": string,"owner_id": string,"slots"?: NonNullable<Json>,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: number,"name"?: string,"owner_id"?: string,"slots"?: NonNullable<Json>,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Player_Black_Market_Purchases": {
                  Row: {
                    "day": string,"listing_id": number,"owner_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"listing_id": number,"owner_id": string,"quantity"?: number
                  }
                  Update: {
                    "day"?: string,"listing_id"?: number,"owner_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Black_Market_Purchases_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "Black_Market_Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Currencies": {
                  Row: {
                    "amount": number,"currency_code": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number,"currency_code": string,"owner_id": string
                  }
                  Update: {
                    "amount"?: number,"currency_code"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Currencies_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"Player_Daycare": {
                  Row: {
                    "monster_a": string,"monster_b": string,"owner_id": string,"ready_at": string,"slot": number,"species_id": number | null,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "monster_a": string,"monster_b": string,"owner_id": string,"ready_at": string,"slot": number,"species_id"?: number | null,"started_at"?: string
                  }
                  Update: {
                    "monster_a"?: string,"monster_b"?: string,"owner_id"?: string,"ready_at"?: string,"slot"?: number,"species_id"?: number | null,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Daycare_monster_a_fkey"
      columns: ["monster_a"]
isOneToOne: false
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Daycare_monster_b_fkey"
      columns: ["monster_b"]
isOneToOne: false
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Daycare_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Dex": {
                  Row: {
                    "owned": boolean,"owned_at": string | null,"owner_id": string,"seen_at": string,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "owned"?: boolean,"owned_at"?: string | null,"owner_id": string,"seen_at"?: string,"species_id": number
                  }
                  Update: {
                    "owned"?: boolean,"owned_at"?: string | null,"owner_id"?: string,"seen_at"?: string,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Dex_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Drop_Records": {
                  Row: {
                    "first_at": string,"item_id": number,"owner_id": string,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "first_at"?: string,"item_id": number,"owner_id": string,"species_id": number
                  }
                  Update: {
                    "first_at"?: string,"item_id"?: number,"owner_id"?: string,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Drop_Records_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Drop_Records_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Equipments": {
                  Row: {
                    "equipment_id": number,"id": string,"monster_id": string | null,"obtained_at": string,"owner_id": string,"plus": number
                  }
                  ComputedFields: never
                  Insert: {
                    "equipment_id": number,"id"?: string,"monster_id"?: string | null,"obtained_at"?: string,"owner_id": string,"plus"?: number
                  }
                  Update: {
                    "equipment_id"?: number,"id"?: string,"monster_id"?: string | null,"obtained_at"?: string,"owner_id"?: string,"plus"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Equipments_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Equipments_monster_id_fkey"
      columns: ["monster_id"]
isOneToOne: false
      referencedRelation: "Player_Monsters"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Event_Exchanges": {
                  Row: {
                    "count": number,"exchange_id": number,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"exchange_id": number,"owner_id": string
                  }
                  Update: {
                    "count"?: number,"exchange_id"?: number,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Event_Exchanges_exchange_id_fkey"
      columns: ["exchange_id"]
isOneToOne: false
      referencedRelation: "Event_Exchanges"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Event_Missions": {
                  Row: {
                    "claimed_at": string | null,"day": string,"mission_id": number,"owner_id": string,"progress": number
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string | null,"day": string,"mission_id": number,"owner_id": string,"progress"?: number
                  }
                  Update: {
                    "claimed_at"?: string | null,"day"?: string,"mission_id"?: number,"owner_id"?: string,"progress"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Event_Missions_mission_id_fkey"
      columns: ["mission_id"]
isOneToOne: false
      referencedRelation: "Event_Missions"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Farm_Plots": {
                  Row: {
                    "crop_item_id": number,"max_quantity": number,"min_quantity": number,"owner_id": string,"planted_at": string,"ready_at": string,"return_max": number,"return_min": number,"seed_item_id": number | null,"slot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "crop_item_id": number,"max_quantity": number,"min_quantity": number,"owner_id": string,"planted_at"?: string,"ready_at": string,"return_max"?: number,"return_min"?: number,"seed_item_id"?: number | null,"slot": number
                  }
                  Update: {
                    "crop_item_id"?: number,"max_quantity"?: number,"min_quantity"?: number,"owner_id"?: string,"planted_at"?: string,"ready_at"?: string,"return_max"?: number,"return_min"?: number,"seed_item_id"?: number | null,"slot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Farm_Plots_crop_item_id_fkey"
      columns: ["crop_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Farm_Plots_seed_item_id_fkey"
      columns: ["seed_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Fusion_Quad_Recipes": {
                  Row: {
                    "created_at": string,"owner_id": string,"recipe_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"owner_id": string,"recipe_id": number
                  }
                  Update: {
                    "created_at"?: string,"owner_id"?: string,"recipe_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Fusion_Quad_Recipes_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "Fusion_Quad_Recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Fusion_Recipes": {
                  Row: {
                    "created_at": string,"owner_id": string,"recipe_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"owner_id": string,"recipe_id": number
                  }
                  Update: {
                    "created_at"?: string,"owner_id"?: string,"recipe_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Fusion_Recipes_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "Fusion_Recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Hatchery": {
                  Row: {
                    "egg_item_id": number | null,"egg_name": string,"egg_rank": string | null,"level": number,"owner_id": string,"ready_at": string,"slot": number,"species_id": number | null,"started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "egg_item_id"?: number | null,"egg_name": string,"egg_rank"?: string | null,"level"?: number,"owner_id": string,"ready_at": string,"slot": number,"species_id"?: number | null,"started_at"?: string
                  }
                  Update: {
                    "egg_item_id"?: number | null,"egg_name"?: string,"egg_rank"?: string | null,"level"?: number,"owner_id"?: string,"ready_at"?: string,"slot"?: number,"species_id"?: number | null,"started_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Hatchery_egg_item_id_fkey"
      columns: ["egg_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Player_Hatchery_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Items": {
                  Row: {
                    "item_id": number,"owner_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": number,"owner_id": string,"quantity": number
                  }
                  Update: {
                    "item_id"?: number,"owner_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Monsters": {
                  Row: {
                    "alloc_atk": number,"alloc_def": number,"alloc_hp": number,"alloc_int": number,"alloc_mp": number,"alloc_spd": number,"auto_favor_skills": (number)[],"auto_off_skills": (number)[],"exp": number,"growth_bonus": NonNullable<Json>,"id": string,"in_daycare": boolean,"in_storage": boolean,"level": number,"level_cap": number,"limit_points": number,"locked": boolean,"nickname": string | null,"obtained_at": string,"owner_id": string,"parent_a_species_id": number | null,"parent_b_species_id": number | null,"party_slot": number | null,"source": string | null,"species_id": number,"stat_bonus": NonNullable<Json>,"tactic": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alloc_atk"?: number,"alloc_def"?: number,"alloc_hp"?: number,"alloc_int"?: number,"alloc_mp"?: number,"alloc_spd"?: number,"auto_favor_skills"?: (number)[],"auto_off_skills"?: (number)[],"exp"?: number,"growth_bonus"?: NonNullable<Json>,"id"?: string,"in_daycare"?: boolean,"in_storage"?: boolean,"level"?: number,"level_cap"?: number,"limit_points"?: number,"locked"?: boolean,"nickname"?: string | null,"obtained_at"?: string,"owner_id": string,"parent_a_species_id"?: number | null,"parent_b_species_id"?: number | null,"party_slot"?: number | null,"source"?: string | null,"species_id": number,"stat_bonus"?: NonNullable<Json>,"tactic"?: string
                  }
                  Update: {
                    "alloc_atk"?: number,"alloc_def"?: number,"alloc_hp"?: number,"alloc_int"?: number,"alloc_mp"?: number,"alloc_spd"?: number,"auto_favor_skills"?: (number)[],"auto_off_skills"?: (number)[],"exp"?: number,"growth_bonus"?: NonNullable<Json>,"id"?: string,"in_daycare"?: boolean,"in_storage"?: boolean,"level"?: number,"level_cap"?: number,"limit_points"?: number,"locked"?: boolean,"nickname"?: string | null,"obtained_at"?: string,"owner_id"?: string,"parent_a_species_id"?: number | null,"parent_b_species_id"?: number | null,"party_slot"?: number | null,"source"?: string | null,"species_id"?: number,"stat_bonus"?: NonNullable<Json>,"tactic"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Monsters_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Raid_Claims": {
                  Row: {
                    "claimed_at": string,"owner_id": string,"reward_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"owner_id": string,"reward_id": number
                  }
                  Update: {
                    "claimed_at"?: string,"owner_id"?: string,"reward_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Raid_Claims_reward_id_fkey"
      columns: ["reward_id"]
isOneToOne: false
      referencedRelation: "Raid_Rewards"
      referencedColumns: ["id"]
    }
                  ]
                },"Player_Scene_Views": {
                  Row: {
                    "owner_id": string,"scene_id": number,"seen_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "owner_id": string,"scene_id": number,"seen_at"?: string
                  }
                  Update: {
                    "owner_id"?: string,"scene_id"?: number,"seen_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Player_Scene_Views_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "Scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "box_capacity": number,"created_at": string,"daycare_last": NonNullable<Json>,"dish_item_id": number | null,"display_name": string,"farm_last_seeds": NonNullable<Json>,"farm_slots": number,"id": string,"is_admin": boolean,"is_wiki_editor": boolean,"manual_replace": boolean,"starter_chosen": boolean,"tutorial_state": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "box_capacity"?: number,"created_at"?: string,"daycare_last"?: NonNullable<Json>,"dish_item_id"?: number | null,"display_name": string,"farm_last_seeds"?: NonNullable<Json>,"farm_slots"?: number,"id": string,"is_admin"?: boolean,"is_wiki_editor"?: boolean,"manual_replace"?: boolean,"starter_chosen"?: boolean,"tutorial_state"?: string,"updated_at"?: string
                  }
                  Update: {
                    "box_capacity"?: number,"created_at"?: string,"daycare_last"?: NonNullable<Json>,"dish_item_id"?: number | null,"display_name"?: string,"farm_last_seeds"?: NonNullable<Json>,"farm_slots"?: number,"id"?: string,"is_admin"?: boolean,"is_wiki_editor"?: boolean,"manual_replace"?: boolean,"starter_chosen"?: boolean,"tutorial_state"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_dish_item_id_fkey"
      columns: ["dish_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Raid_Contributions": {
                  Row: {
                    "damage": number,"owner_id": string,"raid_id": number,"runs": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "damage"?: number,"owner_id": string,"raid_id": number,"runs"?: number,"updated_at"?: string
                  }
                  Update: {
                    "damage"?: number,"owner_id"?: string,"raid_id"?: number,"runs"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Raid_Contributions_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Raid_Contributions_raid_id_fkey"
      columns: ["raid_id"]
isOneToOne: false
      referencedRelation: "Event_Raids"
      referencedColumns: ["id"]
    }
                  ]
                },"Raid_Rewards": {
                  Row: {
                    "id": number,"kind": string,"raid_id": number,"reward_id": number | null,"reward_kind": string,"reward_level": number | null,"reward_quantity": number,"sort_order": number,"threshold": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"kind": string,"raid_id": number,"reward_id"?: number | null,"reward_kind": string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number,"threshold": number
                  }
                  Update: {
                    "id"?: never,"kind"?: string,"raid_id"?: number,"reward_id"?: number | null,"reward_kind"?: string,"reward_level"?: number | null,"reward_quantity"?: number,"sort_order"?: number,"threshold"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Raid_Rewards_raid_id_fkey"
      columns: ["raid_id"]
isOneToOne: false
      referencedRelation: "Event_Raids"
      referencedColumns: ["id"]
    }
                  ]
                },"Ranks": {
                  Row: {
                    "code": string,"exp_rate": number,"fusion_item_id": number | null,"fusion_item_quantity": number,"fusion_rankup_level_sum": number | null,"growth_rate": number,"recruit_rate": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"exp_rate": number,"fusion_item_id"?: number | null,"fusion_item_quantity"?: number,"fusion_rankup_level_sum"?: number | null,"growth_rate"?: number,"recruit_rate": number,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"exp_rate"?: number,"fusion_item_id"?: number | null,"fusion_item_quantity"?: number,"fusion_rankup_level_sum"?: number | null,"growth_rate"?: number,"recruit_rate"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Ranks_fusion_item_id_fkey"
      columns: ["fusion_item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Resistance_Levels": {
                  Row: {
                    "code": string,"effect": string,"multiplier": number,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"effect"?: string,"multiplier": number,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"effect"?: string,"multiplier"?: number,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Scene_Lines": {
                  Row: {
                    "character_id": number | null,"portrait_id": number | null,"position": string,"scene_id": number,"sort_order": number,"speaker": string | null,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "character_id"?: number | null,"portrait_id"?: number | null,"position"?: string,"scene_id": number,"sort_order": number,"speaker"?: string | null,"text"?: string
                  }
                  Update: {
                    "character_id"?: number | null,"portrait_id"?: number | null,"position"?: string,"scene_id"?: number,"sort_order"?: number,"speaker"?: string | null,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Scene_Lines_character_id_fkey"
      columns: ["character_id"]
isOneToOne: false
      referencedRelation: "Characters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Scene_Lines_portrait_id_fkey"
      columns: ["portrait_id"]
isOneToOne: false
      referencedRelation: "Character_Portraits"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Scene_Lines_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "Scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"Scene_Triggers": {
                  Row: {
                    "once": boolean,"scene_id": number,"trigger": string
                  }
                  ComputedFields: never
                  Insert: {
                    "once"?: boolean,"scene_id": number,"trigger": string
                  }
                  Update: {
                    "once"?: boolean,"scene_id"?: number,"trigger"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Scene_Triggers_scene_id_fkey"
      columns: ["scene_id"]
isOneToOne: false
      referencedRelation: "Scenes"
      referencedColumns: ["id"]
    }
                  ]
                },"Scenes": {
                  Row: {
                    "id": number,"name": string,"note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"name": string,"note"?: string | null
                  }
                  Update: {
                    "id"?: number,"name"?: string,"note"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"Shop_Items": {
                  Row: {
                    "equipment_id": number | null,"id": number,"item_id": number | null,"price": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "equipment_id"?: number | null,"id"?: never,"item_id"?: number | null,"price": number,"sort_order"?: number
                  }
                  Update: {
                    "equipment_id"?: number | null,"id"?: never,"item_id"?: number | null,"price"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Shop_Items_equipment_id_fkey"
      columns: ["equipment_id"]
isOneToOne: false
      referencedRelation: "Equipments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Shop_Items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"Size_Rules": {
                  Row: {
                    "atk_rate": number,"def_rate": number,"hp_rate": number,"int_rate": number,"mp_rate": number,"size": number,"skill_slots": number,"spd_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "atk_rate"?: number,"def_rate"?: number,"hp_rate"?: number,"int_rate"?: number,"mp_rate"?: number,"size": number,"skill_slots"?: number,"spd_rate"?: number
                  }
                  Update: {
                    "atk_rate"?: number,"def_rate"?: number,"hp_rate"?: number,"int_rate"?: number,"mp_rate"?: number,"size"?: number,"skill_slots"?: number,"spd_rate"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Skill_Buffs": {
                  Row: {
                    "chance": number,"id": number,"kind": string,"percent": number | null,"skill_id": number,"sort_order": number,"stat": string | null,"stats": (string)[] | null,"status_ids": (number)[] | null,"to_self": boolean,"turns_max": number | null,"turns_min": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chance"?: number,"id"?: never,"kind": string,"percent"?: number | null,"skill_id": number,"sort_order"?: number,"stat"?: string | null,"stats"?: (string)[] | null,"status_ids"?: (number)[] | null,"to_self"?: boolean,"turns_max"?: number | null,"turns_min"?: number | null
                  }
                  Update: {
                    "chance"?: number,"id"?: never,"kind"?: string,"percent"?: number | null,"skill_id"?: number,"sort_order"?: number,"stat"?: string | null,"stats"?: (string)[] | null,"status_ids"?: (number)[] | null,"to_self"?: boolean,"turns_max"?: number | null,"turns_min"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Skill_Buffs_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Skill_Effects": {
                  Row: {
                    "chance": number,"skill_id": number,"status_effect_id": number,"to_self": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "chance"?: number,"skill_id": number,"status_effect_id": number,"to_self"?: boolean
                  }
                  Update: {
                    "chance"?: number,"skill_id"?: number,"status_effect_id"?: number,"to_self"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "Skill_Effects_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Effects_status_effect_id_fkey"
      columns: ["status_effect_id"]
isOneToOne: false
      referencedRelation: "Status_Effects"
      referencedColumns: ["id"]
    }
                  ]
                },"Skill_Gamble": {
                  Row: {
                    "chance_rate": number,"count": number | null,"face": number | null,"id": number,"kind": string,"locked": boolean,"power_rate": number,"result_skill_id": number | null,"skill_id": number,"sort_order": number,"symbol_id": number | null,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "chance_rate"?: number,"count"?: number | null,"face"?: number | null,"id"?: never,"kind": string,"locked"?: boolean,"power_rate"?: number,"result_skill_id"?: number | null,"skill_id": number,"sort_order"?: number,"symbol_id"?: number | null,"weight"?: number
                  }
                  Update: {
                    "chance_rate"?: number,"count"?: number | null,"face"?: number | null,"id"?: never,"kind"?: string,"locked"?: boolean,"power_rate"?: number,"result_skill_id"?: number | null,"skill_id"?: number,"sort_order"?: number,"symbol_id"?: number | null,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Skill_Gamble_result_skill_id_fkey"
      columns: ["result_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Gamble_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Gamble_symbol_id_fkey"
      columns: ["symbol_id"]
isOneToOne: false
      referencedRelation: "Slot_Symbols"
      referencedColumns: ["id"]
    }
                  ]
                },"Skill_Passives": {
                  Row: {
                    "chance": number | null,"dice_face": number | null,"effect_type": string,"element_id": number | null,"id": number,"level": string | null,"max_count": number | null,"min_count": number | null,"mode": string,"skill_id": number,"skill_type_id": number | null,"slot_symbol_id": number | null,"sort_order": number,"stat": string | null,"status_effect_id": number | null,"target_category": string | null,"target_element_id": number | null,"target_skill_id": number | null,"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chance"?: number | null,"dice_face"?: number | null,"effect_type": string,"element_id"?: number | null,"id"?: never,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_id": number,"skill_type_id"?: number | null,"slot_symbol_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Update: {
                    "chance"?: number | null,"dice_face"?: number | null,"effect_type"?: string,"element_id"?: number | null,"id"?: never,"level"?: string | null,"max_count"?: number | null,"min_count"?: number | null,"mode"?: string,"skill_id"?: number,"skill_type_id"?: number | null,"slot_symbol_id"?: number | null,"sort_order"?: number,"stat"?: string | null,"status_effect_id"?: number | null,"target_category"?: string | null,"target_element_id"?: number | null,"target_skill_id"?: number | null,"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Skill_Passives_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Skill_Passives_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_slot_symbol_id_fkey"
      columns: ["slot_symbol_id"]
isOneToOne: false
      referencedRelation: "Slot_Symbols"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_status_effect_id_fkey"
      columns: ["status_effect_id"]
isOneToOne: false
      referencedRelation: "Status_Effects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_target_element_id_fkey"
      columns: ["target_element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skill_Passives_target_skill_id_fkey"
      columns: ["target_skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    }
                  ]
                },"Skill_Types": {
                  Row: {
                    "id": number,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: number,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "id"?: number,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Skills": {
                  Row: {
                    "accuracy": number,"attack_stat": string,"category": string,"crit_rate": number | null,"defense_stat": string,"description": string | null,"drain_percent": number | null,"element_id": number | null,"gamble_kind": string | null,"hits_chance": number,"hits_max": number,"hits_min": number,"hits_only": boolean,"id": number,"ignore_substitute": boolean,"mp_cost": number,"name": string | null,"power": number,"revive_chance": number | null,"revive_hp_percent": number,"self_condition": string,"self_faint": boolean,"self_hp_percent": number | null,"skill_type_id": number | null,"slot_chance_rate": number,"slot_cost": number,"slot_power_rate": number,"slot_reels": number,"slot_speed": number,"speed_mod": number | null,"stat_curve": Json | null,"stat_ref_percent": number | null,"status_bonus": Json | null,"target": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy"?: number,"attack_stat"?: string,"category"?: string,"crit_rate"?: number | null,"defense_stat"?: string,"description"?: string | null,"drain_percent"?: number | null,"element_id"?: number | null,"gamble_kind"?: string | null,"hits_chance"?: number,"hits_max"?: number,"hits_min"?: number,"hits_only"?: boolean,"id"?: number,"ignore_substitute"?: boolean,"mp_cost"?: number,"name"?: string | null,"power"?: number,"revive_chance"?: number | null,"revive_hp_percent"?: number,"self_condition"?: string,"self_faint"?: boolean,"self_hp_percent"?: number | null,"skill_type_id"?: number | null,"slot_chance_rate"?: number,"slot_cost"?: number,"slot_power_rate"?: number,"slot_reels"?: number,"slot_speed"?: number,"speed_mod"?: number | null,"stat_curve"?: Json | null,"stat_ref_percent"?: number | null,"status_bonus"?: Json | null,"target"?: string
                  }
                  Update: {
                    "accuracy"?: number,"attack_stat"?: string,"category"?: string,"crit_rate"?: number | null,"defense_stat"?: string,"description"?: string | null,"drain_percent"?: number | null,"element_id"?: number | null,"gamble_kind"?: string | null,"hits_chance"?: number,"hits_max"?: number,"hits_min"?: number,"hits_only"?: boolean,"id"?: number,"ignore_substitute"?: boolean,"mp_cost"?: number,"name"?: string | null,"power"?: number,"revive_chance"?: number | null,"revive_hp_percent"?: number,"self_condition"?: string,"self_faint"?: boolean,"self_hp_percent"?: number | null,"skill_type_id"?: number | null,"slot_chance_rate"?: number,"slot_cost"?: number,"slot_power_rate"?: number,"slot_reels"?: number,"slot_speed"?: number,"speed_mod"?: number | null,"stat_curve"?: Json | null,"stat_ref_percent"?: number | null,"status_bonus"?: Json | null,"target"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Skills_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Skills_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    }
                  ]
                },"Slot_Symbols": {
                  Row: {
                    "color": string | null,"id": number,"image_path": string | null,"label": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string | null,"id"?: never,"image_path"?: string | null,"label": string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "color"?: string | null,"id"?: never,"image_path"?: string | null,"label"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"Species_Drops": {
                  Row: {
                    "chance": number,"id": number,"item_id": number,"max_quantity": number,"min_quantity": number,"rarity": string,"sort_order": number,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "chance": number,"id"?: never,"item_id": number,"max_quantity"?: number,"min_quantity"?: number,"rarity"?: string,"sort_order"?: number,"species_id": number
                  }
                  Update: {
                    "chance"?: number,"id"?: never,"item_id"?: number,"max_quantity"?: number,"min_quantity"?: number,"rarity"?: string,"sort_order"?: number,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Species_Drops_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Species_Drops_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Species_Element_Resistances": {
                  Row: {
                    "element_id": number,"level": string,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "element_id": number,"level": string,"species_id": number
                  }
                  Update: {
                    "element_id"?: number,"level"?: string,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Species_Element_Resistances_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Species_Element_Resistances_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Species_Element_Resistances_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Species_Skills": {
                  Row: {
                    "skill_id": number,"slot": number,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "skill_id": number,"slot": number,"species_id": number
                  }
                  Update: {
                    "skill_id"?: number,"slot"?: number,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Species_Skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "Skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Species_Skills_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Species_Status_Resistances": {
                  Row: {
                    "level": string,"species_id": number,"status_effect_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "level": string,"species_id": number,"status_effect_id": number
                  }
                  Update: {
                    "level"?: string,"species_id"?: number,"status_effect_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Species_Status_Resistances_level_fkey"
      columns: ["level"]
isOneToOne: false
      referencedRelation: "Resistance_Levels"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Species_Status_Resistances_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Species_Status_Resistances_status_effect_id_fkey"
      columns: ["status_effect_id"]
isOneToOne: false
      referencedRelation: "Status_Effects"
      referencedColumns: ["id"]
    }
                  ]
                },"Species_Type_Resistances": {
                  Row: {
                    "level": string,"skill_type_id": number,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "level": string,"skill_type_id": number,"species_id": number
                  }
                  Update: {
                    "level"?: string,"skill_type_id"?: number,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Species_Type_Resistances_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Species_Type_Resistances_species_id_fkey"
      columns: ["species_id"]
isOneToOne: false
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Starter_Options": {
                  Row: {
                    "level": number,"message": string | null,"sort_order": number,"species_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "level"?: number,"message"?: string | null,"sort_order"?: number,"species_id": number
                  }
                  Update: {
                    "level"?: number,"message"?: string | null,"sort_order"?: number,"species_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "Starter_Options_species_id_fkey"
      columns: ["species_id"]
isOneToOne: true
      referencedRelation: "Monster_Species"
      referencedColumns: ["id"]
    }
                  ]
                },"Status_Effects": {
                  Row: {
                    "barrier_kind": string | null,"chance": number | null,"description": string | null,"effect_type": string,"element_id": number | null,"has_resist": boolean,"id": number,"name": string,"skill_type_id": number | null,"stages": number,"stat": string | null,"trigger_buffs": Json | null,"trigger_status_ids": (number)[] | null,"turns_max": number | null,"turns_min": number | null,"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "barrier_kind"?: string | null,"chance"?: number | null,"description"?: string | null,"effect_type"?: string,"element_id"?: number | null,"has_resist"?: boolean,"id"?: number,"name": string,"skill_type_id"?: number | null,"stages"?: number,"stat"?: string | null,"trigger_buffs"?: Json | null,"trigger_status_ids"?: (number)[] | null,"turns_max"?: number | null,"turns_min"?: number | null,"value"?: number | null
                  }
                  Update: {
                    "barrier_kind"?: string | null,"chance"?: number | null,"description"?: string | null,"effect_type"?: string,"element_id"?: number | null,"has_resist"?: boolean,"id"?: number,"name"?: string,"skill_type_id"?: number | null,"stages"?: number,"stat"?: string | null,"trigger_buffs"?: Json | null,"trigger_status_ids"?: (number)[] | null,"turns_max"?: number | null,"turns_min"?: number | null,"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Status_Effects_element_id_fkey"
      columns: ["element_id"]
isOneToOne: false
      referencedRelation: "Elements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Status_Effects_skill_type_id_fkey"
      columns: ["skill_type_id"]
isOneToOne: false
      referencedRelation: "Skill_Types"
      referencedColumns: ["id"]
    }
                  ]
                },"Status_Icons": {
                  Row: {
                    "image_path": string | null,"key": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "image_path"?: string | null,"key": string,"updated_at"?: string
                  }
                  Update: {
                    "image_path"?: string | null,"key"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Story_Chapters": {
                  Row: {
                    "description": string | null,"id": number,"sort_order": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string | null,"id"?: never,"sort_order"?: number,"title": string
                  }
                  Update: {
                    "description"?: string | null,"id"?: never,"sort_order"?: number,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Treasure_Chests": {
                  Row: {
                    "area_id": number | null,"created_at": string,"currency_code": string | null,"expedition_id": string | null,"id": number,"item_id": number | null,"opened_at": string | null,"owner_id": string,"quantity": number,"special": boolean,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area_id"?: number | null,"created_at"?: string,"currency_code"?: string | null,"expedition_id"?: string | null,"id"?: never,"item_id"?: number | null,"opened_at"?: string | null,"owner_id": string,"quantity": number,"special"?: boolean,"status"?: string
                  }
                  Update: {
                    "area_id"?: number | null,"created_at"?: string,"currency_code"?: string | null,"expedition_id"?: string | null,"id"?: never,"item_id"?: number | null,"opened_at"?: string | null,"owner_id"?: string,"quantity"?: number,"special"?: boolean,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "Treasure_Chests_area_id_fkey"
      columns: ["area_id"]
isOneToOne: false
      referencedRelation: "Areas"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Treasure_Chests_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "Currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "Treasure_Chests_expedition_id_fkey"
      columns: ["expedition_id"]
isOneToOne: false
      referencedRelation: "Expeditions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Treasure_Chests_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "Items"
      referencedColumns: ["id"]
    }
                  ]
                },"UI_Elements": {
                  Row: {
                    "height": number,"id": string,"props": NonNullable<Json>,"screen_key": string,"type": string,"width": number,"x": number,"y": number,"z_index": number
                  }
                  ComputedFields: never
                  Insert: {
                    "height"?: number,"id"?: string,"props"?: NonNullable<Json>,"screen_key": string,"type": string,"width"?: number,"x"?: number,"y"?: number,"z_index"?: number
                  }
                  Update: {
                    "height"?: number,"id"?: string,"props"?: NonNullable<Json>,"screen_key"?: string,"type"?: string,"width"?: number,"x"?: number,"y"?: number,"z_index"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "UI_Elements_screen_key_fkey"
      columns: ["screen_key"]
isOneToOne: false
      referencedRelation: "UI_Screens"
      referencedColumns: ["key"]
    }
                  ]
                },"UI_Screens": {
                  Row: {
                    "background_color": string | null,"background_image_path": string | null,"key": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "background_color"?: string | null,"background_image_path"?: string | null,"key": string,"updated_at"?: string
                  }
                  Update: {
                    "background_color"?: string | null,"background_image_path"?: string | null,"key"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"Wiki_Pages": {
                  Row: {
                    "body": string,"category": string,"created_at": string,"created_by": string | null,"id": number,"published": boolean,"sort_order": number,"title": string,"updated_at": string,"updated_by": string | null,"updated_by_name": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: never,"published"?: boolean,"sort_order"?: number,"title": string,"updated_at"?: string,"updated_by"?: string | null,"updated_by_name"?: string | null
                  }
                  Update: {
                    "body"?: string,"category"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: never,"published"?: boolean,"sort_order"?: number,"title"?: string,"updated_at"?: string,"updated_by"?: string | null,"updated_by_name"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "Wiki_Pages_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "Wiki_Pages_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_image_usage":
{ Args: Record<PropertyKey, never>; Returns: {
              "bytes": number,"path": string,"uses": number
            }[]
                           },
"admin_list_players":
{ Args: { "p_query"?: string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"id": string,"is_wiki_editor": boolean
            }[]
                           },
"admin_replace_image_path":
{ Args: { "p_new": string,"p_old": string }; Returns: number
                           },
"admin_set_wiki_editor":
{ Args: { "p_on": boolean,"p_user": string }; Returns: undefined
                           },
"allocate_limit_point":
{ Args: { "p_monster_id": string,"p_stat": string }; Returns: number
                           },
"apply_expedition_item":
{ Args: { "p_exp_multiplier"?: number,"p_expedition_id": string,"p_item_id": number,"p_owner_id": string,"p_party_state"?: Json }; Returns: undefined
                           },
"arena_party_size_ok":
{ Args: { "p_owner_id": string }; Returns: boolean
                           },
"arena_ranking":
{ Args: { "p_limit"?: number }; Returns: {
              "draws": number,"losses": number,"name": string,"owner_id": string,"rating": number,"wins": number
            }[]
                           },
"arena_rate":
{ Args: { "p_opponent_rating": number,"p_owner_id": string,"p_score": number }; Returns: number
                           },
"arena_reward":
{ Args: { "p_owner_id": string,"p_quantity": number }; Returns: number
                           },
"arena_settle":
{ Args: { "p_match_id": string }; Returns: Json
                           },
"arena_shop_buy":
{ Args: { "p_quantity": number,"p_shop_item_id": number }; Returns: undefined
                           },
"arena_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"assert_not_exploring":
{ Args: { "p_owner_id": string }; Returns: undefined
                           },
"begin_expedition_battle":
{ Args: { "p_event": Json,"p_expected_position": number,"p_expedition_id": string,"p_state": Json }; Returns: string
                           },
"black_market_buy":
{ Args: { "p_listing_id": number,"p_quantity": number }; Returns: undefined
                           },
"black_market_day":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"black_market_lineup":
{ Args: { "p_day"?: string }; Returns: {
              "listing_id": number
            }[]
                           },
"black_market_today":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"bump_event_missions":
{ Args: { "p_amount": number,"p_area_id": number,"p_item_id": number,"p_metric": string,"p_owner_id": string }; Returns: undefined
                           },
"challenge_ranking":
{ Args: { "p_area_id": number,"p_limit"?: number }; Returns: {
              "achieved_at": string,"damage": number,"is_me": boolean,"name": string,"party": Json,"rank": number
            }[]
                           },
"claim_event_mission":
{ Args: { "p_mission_id": number }; Returns: undefined
                           },
"claim_raid_reward":
{ Args: { "p_reward_id": number }; Returns: undefined
                           },
"cleared_area_ids":
{ Args: Record<PropertyKey, never>; Returns: number[]
                           },
"commit_battle_turn":
{ Args: { "p_battle_id": string,"p_boss"?: boolean,"p_currency_multiplier"?: number,"p_event"?: Json,"p_exp"?: Json,"p_expected_turn": number,"p_item_id"?: number,"p_loot"?: Json,"p_party_state"?: Json,"p_recruit"?: Json,"p_result"?: string,"p_state": Json }; Returns: Json
                           },
"commit_expedition_step":
{ Args: { "p_advance": boolean,"p_currency_multiplier"?: number,"p_event": Json,"p_expected_position": number,"p_expedition_id": string,"p_finish"?: string,"p_loot"?: Json,"p_recruit"?: Json }; Returns: Json
                           },
"consume_item":
{ Args: { "p_item_id": number,"p_owner_id": string,"p_quantity"?: number }; Returns: number
                           },
"cook_dish":
{ Args: { "p_count"?: number,"p_item_id": number }; Returns: number
                           },
"create_expedition":
{ Args: { "p_area_id": number,"p_owner_id": string }; Returns: string
                           },
"create_skip_expedition":
{ Args: { "p_area_id": number,"p_owner_id": string }; Returns: string
                           },
"create_species":
{ Args: { "p_name": string,"p_rank": string,"p_size": number }; Returns: number
                           },
"daycare_collect":
{ Args: { "p_cancel"?: boolean,"p_slot": number }; Returns: Json
                           },
"daycare_deposit":
{ Args: { "p_monster_a": string,"p_monster_b": string,"p_slot": number }; Returns: string
                           },
"delete_area":
{ Args: { "p_area_id": number }; Returns: undefined
                           },
"delete_arena_party":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_character":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_equipment":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_event":
{ Args: { "p_event_id": number }; Returns: undefined
                           },
"delete_item":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_party_preset":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_scene":
{ Args: { "p_id": number }; Returns: undefined
                           },
"delete_skill":
{ Args: { "p_skill_id": number }; Returns: undefined
                           },
"delete_species":
{ Args: { "p_species_id": number }; Returns: undefined
                           },
"delete_status_effect":
{ Args: { "p_id": number }; Returns: undefined
                           },
"dex_mark_seen":
{ Args: { "p_owner_id": string,"p_species_ids": (number)[] }; Returns: undefined
                           },
"dex_species_of":
{ Args: { "p_side": string,"p_state": Json }; Returns: (number)[]
                           },
"element_resistance":
{ Args: { "p_attack_element_id": number,"p_species_id": number }; Returns: string
                           },
"equip_equipment":
{ Args: { "p_equipment_id": string,"p_monster_id": string }; Returns: undefined
                           },
"equipment_holder_stats":
{ Args: Record<PropertyKey, never>; Returns: {
              "equipment_id": number,"holders": number,"total": number
            }[]
                           },
"event_active":
{ Args: { "p_event_id": number }; Returns: boolean
                           },
"event_exchange":
{ Args: { "p_exchange_id": number,"p_times": number }; Returns: undefined
                           },
"event_mission_day":
{ Args: { "p_kind": string }; Returns: string
                           },
"exp_to_next":
{ Args: { "p_level": number,"p_rank": string }; Returns: number
                           },
"fix_party_sizes":
{ Args: { "p_owner_id"?: string }; Returns: number
                           },
"forge_craft":
{ Args: { "p_equipment_id": number }; Returns: string
                           },
"forge_upgrade":
{ Args: { "p_player_equipment_id": string }; Returns: number
                           },
"fuse_monsters":
{ Args: { "p_child_species_id": number,"p_growth_bonus": Json,"p_item_id"?: number,"p_item_quantity"?: number,"p_owner_id": string,"p_parent_a": string,"p_parent_b": string,"p_skill_ids": (number)[],"p_stat_bonus": Json }; Returns: {
              "in_storage": boolean,"monster_id": string
            }[]
                           },
"game_day":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"grant_currency":
{ Args: { "p_amount": number,"p_currency_code": string,"p_owner_id": string }; Returns: number
                           },
"grant_equipment":
{ Args: { "p_equipment_id": number,"p_owner_id": string,"p_plus"?: number }; Returns: string
                           },
"grant_event_reward":
{ Args: { "p_kind": string,"p_level": number,"p_owner_id": string,"p_quantity": number,"p_ref_id": number }; Returns: undefined
                           },
"grant_exp":
{ Args: { "p_amount": number,"p_monster_id": string }; Returns: number
                           },
"grant_item":
{ Args: { "p_item_id": number,"p_owner_id": string,"p_quantity"?: number }; Returns: number
                           },
"grant_monster":
{ Args: { "p_level"?: number,"p_owner_id": string,"p_source"?: string,"p_species_id": number }; Returns: {
              "in_storage": boolean,"monster_id": string
            }[]
                           },
"harvest_plot":
{ Args: { "p_slot": number }; Returns: Json
                           },
"hatch_collect":
{ Args: { "p_slot": number }; Returns: Json
                           },
"incubate_egg":
{ Args: { "p_item_id": number,"p_slot": number }; Returns: string
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_wiki_editor":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"item_holder_stats":
{ Args: Record<PropertyKey, never>; Returns: {
              "holders": number,"item_id": number,"total": number
            }[]
                           },
"jst_weekday":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"layout_cells_ok":
{ Args: { "p_owner_id": string,"p_slots": Json }; Returns: boolean
                           },
"learn_skill_from_item":
{ Args: { "p_forget_slots"?: (number)[],"p_item_id": number,"p_monster_id": string }; Returns: Json
                           },
"load_arena_party":
{ Args: { "p_id": number }; Returns: number
                           },
"load_party_preset":
{ Args: { "p_id": number }; Returns: number
                           },
"mark_scene_seen":
{ Args: { "p_scene_id": number }; Returns: undefined
                           },
"move_monster":
{ Args: { "p_monster_id": string,"p_target_slot": number }; Returns: undefined
                           },
"open_chest":
{ Args: { "p_chest_id": number }; Returns: {
              "currency_code": string,"currency_name": string,"item_id": number,"item_image_path": string,"item_name": string,"quantity": number
            }[]
                           },
"party_preset_limit":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"party_size_limit":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"plant_seed":
{ Args: { "p_seed_item_id": number,"p_slot": number }; Returns: string
                           },
"raid_open":
{ Args: { "r": Omit<Database["public"]['Tables']["Event_Raids"]['Row'], Database["public"]['Tables']["Event_Raids"]['ComputedFields']> }; Returns: boolean
                           },
"raid_ranking":
{ Args: { "p_limit"?: number,"p_raid_id": number }; Returns: {
              "damage": number,"is_me": boolean,"name": string,"rank": number,"runs": number
            }[]
                           },
"rank_exp_rate":
{ Args: { "p_rank": string }; Returns: number
                           },
"record_challenge_score":
{ Args: { "p_area_id": number,"p_damage": number,"p_owner_id": string,"p_party": Json }; Returns: Json
                           },
"release_monster":
{ Args: { "p_monster_id": string }; Returns: undefined
                           },
"rename_arena_party":
{ Args: { "p_id": number,"p_name": string }; Returns: undefined
                           },
"rename_party_preset":
{ Args: { "p_id": number,"p_name": string }; Returns: undefined
                           },
"reset_challenge_scores":
{ Args: { "p_area_id": number }; Returns: number
                           },
"reset_event_raid":
{ Args: { "p_raid_id": number }; Returns: undefined
                           },
"reset_ui_layout":
{ Args: { "p_screen_key": string }; Returns: undefined
                           },
"save_area":
{ Args: { "p_area": Json,"p_area_id": number,"p_bosses": Json,"p_encounters": Json,"p_loot": Json,"p_squares": Json }; Returns: number
                           },
"save_area_routes":
{ Args: { "p_area_id": number,"p_encounters": Json,"p_loot": Json,"p_routes": Json,"p_settings": Json }; Returns: undefined
                           },
"save_area_scenes":
{ Args: { "p_area_id": number,"p_scenes": Json }; Returns: undefined
                           },
"save_arena_settings":
{ Args: { "p_listing": Json,"p_settings": Json }; Returns: undefined
                           },
"save_battle_settings":
{ Args: { "p_levels": Json,"p_settings": Json }; Returns: undefined
                           },
"save_black_market":
{ Args: { "p_listing": Json,"p_settings": Json }; Returns: (number)[]
                           },
"save_character":
{ Args: { "p_character": Json,"p_id": number,"p_portraits": Json }; Returns: number
                           },
"save_element_matchups":
{ Args: { "p_matchups": Json }; Returns: undefined
                           },
"save_element_resistances":
{ Args: { "p_element_id": number,"p_levels": Json }; Returns: undefined
                           },
"save_elements":
{ Args: { "p_elements": Json }; Returns: undefined
                           },
"save_equipment":
{ Args: { "p_effects": Json,"p_equipment": Json,"p_id": number }; Returns: number
                           },
"save_equipment_forge":
{ Args: { "p_equipment_id": number,"p_settings": Json }; Returns: undefined
                           },
"save_event":
{ Args: { "p_event": Json,"p_exchanges": Json,"p_missions": Json }; Returns: number
                           },
"save_event_raids":
{ Args: { "p_event_id": number,"p_raids": Json }; Returns: undefined
                           },
"save_fusion_recipes":
{ Args: { "p_quad"?: Json,"p_recipes": Json,"p_selectable": Json }; Returns: undefined
                           },
"save_game_texts":
{ Args: { "p_texts": Json }; Returns: undefined
                           },
"save_help_pages":
{ Args: { "p_pages": Json }; Returns: undefined
                           },
"save_house_settings":
{ Args: { "p_daycare_minutes": number,"p_daycare_slots": number,"p_hatchery_slots": number,"p_species_egg_image_path"?: string,"p_species_egg_minutes": number }; Returns: undefined
                           },
"save_item":
{ Args: { "p_dish_effects"?: Json,"p_fusion_ranks": Json,"p_id": number,"p_ingredients"?: Json,"p_item": Json }; Returns: number
                           },
"save_party_preset":
{ Args: { "p_id": number,"p_name": string }; Returns: number
                           },
"save_rank_growth_rates":
{ Args: { "p_rates": Json }; Returns: undefined
                           },
"save_scene":
{ Args: { "p_id": number,"p_lines": Json,"p_scene": Json }; Returns: number
                           },
"save_scene_triggers":
{ Args: { "p_triggers": Json }; Returns: undefined
                           },
"save_shop":
{ Args: { "p_equipment_sell": Json,"p_item_sell": Json,"p_listing": Json }; Returns: undefined
                           },
"save_size_rules":
{ Args: { "p_rules": Json }; Returns: undefined
                           },
"save_skill":
{ Args: { "p_buffs"?: Json,"p_effects": Json,"p_gamble"?: Json,"p_passives"?: Json,"p_skill": Json,"p_skill_id": number }; Returns: number
                           },
"save_skill_types":
{ Args: { "p_types": Json }; Returns: undefined
                           },
"save_slot_symbols":
{ Args: { "p_symbols": Json }; Returns: undefined
                           },
"save_species_skills":
{ Args: { "p_skill_ids": (number)[],"p_species_id": number }; Returns: undefined
                           },
"save_status_effect":
{ Args: { "p_effect": Json,"p_id": number,"p_resistances": Json }; Returns: number
                           },
"save_story_chapters":
{ Args: { "p_chapters": Json }; Returns: undefined
                           },
"save_type_resistances":
{ Args: { "p_levels": Json,"p_skill_type_id": number }; Returns: undefined
                           },
"save_ui_layout":
{ Args: { "p_background_color": string,"p_background_image_path": string,"p_elements": Json,"p_screen_key": string }; Returns: undefined
                           },
"set_arena_layout":
{ Args: { "p_slots": Json }; Returns: undefined
                           },
"set_arena_listed":
{ Args: { "p_listed": boolean }; Returns: undefined
                           },
"set_arena_slot":
{ Args: { "p_monster_id": string,"p_slot": number }; Returns: undefined
                           },
"set_dice_table":
{ Args: { "p_faces": Json,"p_monster_id": string,"p_skill_id": number }; Returns: undefined
                           },
"set_dish":
{ Args: { "p_item_id": number }; Returns: undefined
                           },
"set_manual_replace":
{ Args: { "p_manual": boolean }; Returns: undefined
                           },
"set_monster_auto":
{ Args: { "p_auto_favor_skills"?: (number)[],"p_auto_off_skills": (number)[],"p_monster_id": string,"p_tactic": string }; Returns: undefined
                           },
"set_monster_lock":
{ Args: { "p_locked": boolean,"p_monster_id": string }; Returns: undefined
                           },
"set_monster_nickname":
{ Args: { "p_monster_id": string,"p_nickname": string }; Returns: string
                           },
"set_party_layout":
{ Args: { "p_slots": Json }; Returns: undefined
                           },
"set_species_drops":
{ Args: { "p_drops": Json,"p_species_id": number }; Returns: undefined
                           },
"set_species_exp_multiplier":
{ Args: { "p_multiplier": number,"p_species_id": number }; Returns: undefined
                           },
"set_species_image":
{ Args: { "p_path": string,"p_species_id": number }; Returns: undefined
                           },
"set_species_size":
{ Args: { "p_size": number,"p_species_id": number }; Returns: number
                           },
"set_species_stats":
{ Args: { "p_species_id": number,"p_stats": Json }; Returns: undefined
                           },
"set_status_icon":
{ Args: { "p_key": string,"p_path": string }; Returns: undefined
                           },
"shop_buy":
{ Args: { "p_quantity": number,"p_shop_item_id": number }; Returns: undefined
                           },
"shop_sell_equipment":
{ Args: { "p_equipment_id": string }; Returns: number
                           },
"shop_sell_item":
{ Args: { "p_item_id": number,"p_quantity": number }; Returns: number
                           },
"skill_slots_for_species":
{ Args: { "p_species_id": number }; Returns: number
                           },
"species_egg_item":
{ Args: { "p_species_id": number }; Returns: number
                           },
"spend_currency":
{ Args: { "p_amount": number,"p_currency_code": string,"p_owner_id": string }; Returns: number
                           },
"status_resistance":
{ Args: { "p_species_id": number,"p_status_effect_id": number }; Returns: string
                           },
"update_species_profile":
{ Args: { "p_description": string,"p_element_id": number,"p_name": string,"p_rank": string,"p_species_id": number }; Returns: undefined
                           },
"use_field_item":
{ Args: { "p_item_id": number }; Returns: undefined
                           },
"withdraw_from_storage":
{ Args: { "p_monster_id": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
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
