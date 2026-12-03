import type * as THREE from 'three';
import type { Bag } from '../resources/Inventory';

/**
 * Qualquer objeto do mundo com o qual as ferramentas interagem
 * (sucata, destroços escaneáveis, meteoros).
 */
export interface Target {
  object: THREE.Object3D;
  velocity: THREE.Vector3;
  radius: number;
  label: string;
  /** Pode ser puxado pelo gancho? */
  hookable: boolean;
  hooked: boolean;
  /** Puxado pela rede (ignora limite de tamanho). */
  netted?: boolean;
  /** id do fragmento escaneável (destroços de nave). */
  fragment?: string;
  /** Meteoro mineirável com laser. */
  mineable?: boolean;
  loot: Bag;
  dead: boolean;
  /** Identificador estável (sincronização em rede). */
  id?: number;
  /** Bicho de planeta (a espada acerta; o scanner mostra a vida). */
  creature?: boolean;
  /** Ponto para onde puxar (ex.: mão de outro jogador). */
  pullTo?: THREE.Vector3;
}

export interface TargetSource {
  targets(): Target[];
}
