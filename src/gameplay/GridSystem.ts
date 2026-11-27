import {
  CELL_SIZE,
  CORE_BASE_STATS,
  CORE_COL,
  CORE_ROW,
  GRID_COLS,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Y,
  GRID_ROWS,
  NODE_BLUEPRINTS
} from '../config/constants';
import { dist, pointToSegmentDist } from '../core/MathUtils';
import type {
  ComputedMetaBonuses,
  GridCoord,
  GridNode,
  PlaceableNodeKind,
  PowerWire,
  Vec2
} from '../types/game';

export interface WireValidationResult {
  valid: boolean;
  fromId: string;
  toId: string;
  reason?: string;
}

/**
 * Manages the tactical grid, energy node placement, directed power-wire graph,
 * BFS power propagation from the central CPU Core, and Amplifier/Splitter auras.
 */
export class GridSystem {
  public readonly nodes: Map<string, GridNode> = new Map();
  public readonly wires: PowerWire[] = [];
  public readonly coreId = 'core';

  private cellIndex: Map<string, string> = new Map();
  private nextNodeUid = 1;
  private nextWireUid = 1;

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.nodes.clear();
    this.wires.length = 0;
    this.cellIndex.clear();
    this.nextNodeUid = 1;
    this.nextWireUid = 1;

    const pos = this.cellToWorld(CORE_COL, CORE_ROW);
    const coreNode: GridNode = {
      id: this.coreId,
      kind: 'core',
      col: CORE_COL,
      row: CORE_ROW,
      x: pos.x,
      y: pos.y,
      tier: 1,
      powered: true,
      hopDistance: 0,
      cooldown: 0.4,
      secondaryTimer: 0,
      angle: -Math.PI / 2,
      recoil: 0,
      pulsePhase: 0,
      spawnAnim: 1,
      ampStacks: 0,
      splitterSynergy: 0,
      totalDamage: 0,
      totalGenerated: 0
    };
    this.nodes.set(coreNode.id, coreNode);
    this.cellIndex.set(this.cellKey(CORE_COL, CORE_ROW), coreNode.id);
  }

  public getCore(): GridNode {
    return this.nodes.get(this.coreId)!;
  }

  public cellKey(col: number, row: number): string {
    return `${col},${row}`;
  }

  public isInsideGrid(col: number, row: number): boolean {
    return col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS;
  }

  public cellToWorld(col: number, row: number): Vec2 {
    return {
      x: GRID_ORIGIN_X + col * CELL_SIZE + CELL_SIZE * 0.5,
      y: GRID_ORIGIN_Y + row * CELL_SIZE + CELL_SIZE * 0.5
    };
  }

  public worldToCell(x: number, y: number): GridCoord | null {
    const col = Math.floor((x - GRID_ORIGIN_X) / CELL_SIZE);
    const row = Math.floor((y - GRID_ORIGIN_Y) / CELL_SIZE);
    if (!this.isInsideGrid(col, row)) return null;
    return { col, row };
  }

  public getNodeAtCell(col: number, row: number): GridNode | null {
    const id = this.cellIndex.get(this.cellKey(col, row));
    if (!id) return null;
    return this.nodes.get(id) ?? null;
  }

  public getNodeAtWorld(x: number, y: number, extraRadius = 42): GridNode | null {
    const cell = this.worldToCell(x, y);
    if (cell) {
      const exact = this.getNodeAtCell(cell.col, cell.row);
      if (exact) return exact;
    }
    let best: GridNode | null = null;
    let bestDist = extraRadius;
    for (const node of this.nodes.values()) {
      const d = dist(x, y, node.x, node.y);
      if (d <= bestDist) {
        bestDist = d;
        best = node;
      }
    }
    return best;
  }

  public canPlaceAt(col: number, row: number): boolean {
    if (!this.isInsideGrid(col, row)) return false;
    return !this.cellIndex.has(this.cellKey(col, row));
  }

  public placeNode(kind: PlaceableNodeKind, col: number, row: number): GridNode | null {
    if (!this.canPlaceAt(col, row)) return null;
    const pos = this.cellToWorld(col, row);
    const id = `n_${this.nextNodeUid++}`;
    const node: GridNode = {
      id,
      kind,
      col,
      row,
      x: pos.x,
      y: pos.y,
      tier: 1,
      powered: false,
      hopDistance: Infinity,
      cooldown: 0.25,
      secondaryTimer: kind === 'miner' ? 2.4 : 0.6,
      angle: -Math.PI / 2,
      recoil: 0,
      pulsePhase: Math.random() * Math.PI * 2,
      spawnAnim: 0,
      ampStacks: 0,
      splitterSynergy: 0,
      totalDamage: 0,
      totalGenerated: 0
    };
    this.nodes.set(id, node);
    this.cellIndex.set(this.cellKey(col, row), id);
    return node;
  }

  public removeNode(nodeId: string): GridNode | null {
    if (nodeId === this.coreId) return null;
    const node = this.nodes.get(nodeId);
    if (!node) return null;

    this.nodes.delete(nodeId);
    this.cellIndex.delete(this.cellKey(node.col, node.row));

    for (let i = this.wires.length - 1; i >= 0; i--) {
      if (this.wires[i].fromId === nodeId || this.wires[i].toId === nodeId) {
        this.wires.splice(i, 1);
      }
    }
    return node;
  }

  public removeWiresForNode(nodeId: string): number {
    let removed = 0;
    for (let i = this.wires.length - 1; i >= 0; i--) {
      if (this.wires[i].fromId === nodeId || this.wires[i].toId === nodeId) {
        this.wires.splice(i, 1);
        removed++;
      }
    }
    return removed;
  }

  public getMaxOutgoingPorts(node: GridNode, bonuses: ComputedMetaBonuses): number {
    if (node.kind === 'core') {
      return CORE_BASE_STATS.basePorts + bonuses.bonusCorePorts;
    }
    const base = NODE_BLUEPRINTS[node.kind].basePorts;
    const tierExtra = node.kind === 'splitter' ? node.tier - 1 : 0;
    return base + bonuses.bonusNodePorts + tierExtra;
  }

  public getUsedOutgoingPorts(nodeId: string): number {
    let count = 0;
    for (let i = 0; i < this.wires.length; i++) {
      if (this.wires[i].fromId === nodeId) count++;
    }
    return count;
  }

  public getWireReach(node: GridNode, bonuses: ComputedMetaBonuses): number {
    if (node.kind === 'core') {
      return CORE_BASE_STATS.baseWireReach * bonuses.wireReachMult;
    }
    const tierReachBonus = 1 + (node.tier - 1) * 0.08;
    return NODE_BLUEPRINTS[node.kind].baseWireReach * bonuses.wireReachMult * tierReachBonus;
  }

  public validateWire(
    sourceId: string,
    targetId: string,
    bonuses: ComputedMetaBonuses
  ): WireValidationResult {
    if (sourceId === targetId) {
      return { valid: false, fromId: sourceId, toId: targetId, reason: 'SAME NODE' };
    }
    const a = this.nodes.get(sourceId);
    const b = this.nodes.get(targetId);
    if (!a || !b) {
      return { valid: false, fromId: sourceId, toId: targetId, reason: 'INVALID TARGET' };
    }

    // Orient wire naturally from powered -> unpowered, or Core -> node
    let from = a;
    let to = b;
    if (b.kind === 'core' || (b.powered && !a.powered)) {
      from = b;
      to = a;
    } else if (a.powered && b.powered && b.hopDistance < a.hopDistance) {
      from = b;
      to = a;
    }

    if (to.kind === 'core') {
      return { valid: false, fromId: from.id, toId: to.id, reason: 'CORE IS SOURCE' };
    }

    // Check duplicates in either direction
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      if (
        (w.fromId === from.id && w.toId === to.id) ||
        (w.fromId === to.id && w.toId === from.id)
      ) {
        return { valid: false, fromId: from.id, toId: to.id, reason: 'ALREADY WIRED' };
      }
    }

    // Distance check
    const maxReach = Math.max(this.getWireReach(from, bonuses), this.getWireReach(to, bonuses));
    const d = dist(from.x, from.y, to.x, to.y);
    if (d > maxReach) {
      return { valid: false, fromId: from.id, toId: to.id, reason: 'OUT OF RANGE' };
    }

    // Port capacity check
    const used = this.getUsedOutgoingPorts(from.id);
    const maxPorts = this.getMaxOutgoingPorts(from, bonuses);
    if (used >= maxPorts) {
      // Try reverse if both powered/unpowered and target has free ports
      if (from.kind !== 'core' && !from.powered && !to.powered) {
        const revUsed = this.getUsedOutgoingPorts(to.id);
        const revMax = this.getMaxOutgoingPorts(to, bonuses);
        if (revUsed < revMax) {
          return { valid: true, fromId: to.id, toId: from.id };
        }
      }
      return {
        valid: false,
        fromId: from.id,
        toId: to.id,
        reason: `NO FREE PORTS (${used}/${maxPorts})`
      };
    }

    return { valid: true, fromId: from.id, toId: to.id };
  }

  public addWire(
    sourceId: string,
    targetId: string,
    bonuses: ComputedMetaBonuses
  ): { wire: PowerWire | null; reason?: string } {
    const check = this.validateWire(sourceId, targetId, bonuses);
    if (!check.valid) {
      return { wire: null, reason: check.reason };
    }

    const wire: PowerWire = {
      id: `w_${this.nextWireUid++}`,
      fromId: check.fromId,
      toId: check.toId,
      active: false,
      pulseOffset: Math.random(),
      createAnim: 0
    };
    this.wires.push(wire);
    return { wire };
  }

  public findWireAtWorld(x: number, y: number, tolerance = 14): PowerWire | null {
    let closest: PowerWire | null = null;
    let bestDist = tolerance;

    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      const from = this.nodes.get(w.fromId);
      const to = this.nodes.get(w.toId);
      if (!from || !to) continue;

      const d = pointToSegmentDist(x, y, from.x, from.y, to.x, to.y);
      if (d <= bestDist) {
        bestDist = d;
        closest = w;
      }
    }
    return closest;
  }

  public removeWire(wireId: string): boolean {
    const idx = this.wires.findIndex((w) => w.id === wireId);
    if (idx === -1) return false;
    this.wires.splice(idx, 1);
    return true;
  }

  /**
   * Runs BFS from the central CPU Core to power connected circuits and compute
   * Amplifier auras and Splitter multishot synergies.
   */
  public recalculateNetwork(bonuses: ComputedMetaBonuses): number {
    for (const node of this.nodes.values()) {
      node.powered = node.kind === 'core';
      node.hopDistance = node.kind === 'core' ? 0 : Infinity;
      node.ampStacks = 0;
      node.splitterSynergy = 0;
    }

    // Build adjacency list from directed wires
    const outgoing = new Map<string, string[]>();
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      w.active = false;
      const list = outgoing.get(w.fromId);
      if (list) list.push(w.toId);
      else outgoing.set(w.fromId, [w.toId]);
    }

    // BFS power propagation from Core
    const queue: string[] = [this.coreId];
    let head = 0;
    while (head < queue.length) {
      const currId = queue[head++];
      const currNode = this.nodes.get(currId);
      if (!currNode) continue;

      const targets = outgoing.get(currId);
      if (!targets) continue;

      for (let i = 0; i < targets.length; i++) {
        const nextId = targets[i];
        const nextNode = this.nodes.get(nextId);
        if (!nextNode) continue;

        if (!nextNode.powered) {
          nextNode.powered = true;
          nextNode.hopDistance = currNode.hopDistance + 1;
          queue.push(nextId);
        }
      }
    }

    // Mark active wires (source powered -> target powered)
    for (let i = 0; i < this.wires.length; i++) {
      const w = this.wires[i];
      const from = this.nodes.get(w.fromId);
      const to = this.nodes.get(w.toId);
      w.active = Boolean(from?.powered && to?.powered);

      // Direct Splitter -> Turret synergy
      if (w.active && from?.kind === 'splitter' && to?.kind === 'turret') {
        to.splitterSynergy += from.tier;
      }
    }

    // Compute Amplifier auras (neighboring Chebyshev distance) & Splitter adjacency
    const allNodes = Array.from(this.nodes.values());
    let poweredCount = 0;
    for (let i = 0; i < allNodes.length; i++) {
      const n = allNodes[i];
      if (n.kind !== 'core' && n.powered) {
        poweredCount++;
      }

      if (n.kind === 'amplifier' && n.powered) {
        const stackWeight = 1 + (n.tier - 1) * 0.5;
        for (let j = 0; j < allNodes.length; j++) {
          const other = allNodes[j];
          if (other.id === n.id || other.kind === 'core' || !other.powered) continue;
          const dc = Math.abs(other.col - n.col);
          const dr = Math.abs(other.row - n.row);
          if (Math.max(dc, dr) <= bonuses.ampRangeCells) {
            other.ampStacks += stackWeight;
          }
        }
      }
    }

    return poweredCount;
  }

  public getUnpoweredNodes(): GridNode[] {
    const out: GridNode[] = [];
    for (const node of this.nodes.values()) {
      if (node.kind !== 'core' && !node.powered) {
        out.push(node);
      }
    }
    return out;
  }
}
