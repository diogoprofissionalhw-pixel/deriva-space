import type { ModuleId } from '../platform/modules';

/** Fragmentos escaneáveis: cada um precisa de N escaneamentos e desbloqueia receitas/módulos. */
export interface FragmentDef {
  id: string;
  nome: string;
  scans: number;
  receitas?: string[];
  modulos?: ModuleId[];
}

export const FRAGMENTS: Record<string, FragmentDef> = {
  frag_fusao: { id: 'frag_fusao', nome: 'Fornalha de fusão', scans: 2, modulos: ['fusao'] },
  frag_fabav: { id: 'frag_fabav', nome: 'Bancada de montagem', scans: 3, modulos: ['fabricador_av'] },
  frag_estufa: { id: 'frag_estufa', nome: 'Módulo hidropônico', scans: 2, modulos: ['estufa'] },
  frag_oficina: { id: 'frag_oficina', nome: 'Braço robótico', scans: 2, modulos: ['oficina'] },
  frag_rede: { id: 'frag_rede', nome: 'Lançador de redes', scans: 2, receitas: ['rede'] },
  frag_traje: { id: 'frag_traje', nome: 'Traje de EVA', scans: 2, receitas: ['traje'] },
  frag_propulsor: { id: 'frag_propulsor', nome: 'Bocal de propulsor', scans: 2, receitas: ['propulsores'] },
  frag_motor: { id: 'frag_motor', nome: 'Motor de ionização', scans: 4, receitas: ['nucleo_ion'], modulos: ['motor_ion'] },
};
