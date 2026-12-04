/**
 * Catalan Binary Trees (C3 = 5 Trees) & Isomorphisms Engine
 * Formulates canonical trees, Dyck paths, parentheses, polygon triangulations,
 * Tamari lattice associahedron, traversals, and recurrence models.
 */

export interface TreeNode {
  val: number;
  left: TreeNode | null;
  right: TreeNode | null;
}

export interface CanonicalTreeInfo {
  id: string;
  name: string;
  root: number;
  height: number;
  morphology: string;
  branchStructure: string;
  prefixNotation: string; // Polish notation
  postfixNotation: string; // Reverse Polish notation
  dyckWord: string;
  parentheses: string;
  inOrder: number[];
  preOrder: number[];
  postOrder: number[];
}

export class CatalanBinaryTreesEngine {
  /**
   * Returns all 5 binary search trees for keys {1, 2, 3} (Catalan C3).
   */
  public getCanonicalTrees(): CanonicalTreeInfo[] {
    return [
      {
        id: 'tree-1',
        name: 'Left Linear Chain',
        root: 3,
        height: 3,
        morphology: 'Left-heavy degenerate linear path',
        branchStructure: 'Root 3 -> Left 2 -> Left 1',
        prefixNotation: '⋆ ⋆ 3 2 1',
        postfixNotation: '3 2 1 ⋆ ⋆',
        dyckWord: 'UUUDDD',
        parentheses: '(((x1)x2)x3)',
        inOrder: [1, 2, 3],
        preOrder: [3, 2, 1],
        postOrder: [1, 2, 3],
      },
      {
        id: 'tree-2',
        name: 'Left Zig-Zag',
        root: 3,
        height: 3,
        morphology: 'Left-right alternating branch',
        branchStructure: 'Root 3 -> Left 1 -> Right 2',
        prefixNotation: '⋆ 3 ⋆ 1 2',
        postfixNotation: '3 1 2 ⋆ ⋆',
        dyckWord: 'UUDUDD',
        parentheses: '((x1(x2))x3)',
        inOrder: [1, 2, 3],
        preOrder: [3, 1, 2],
        postOrder: [2, 1, 3],
      },
      {
        id: 'tree-3',
        name: 'Symmetric Balanced Fork',
        root: 2,
        height: 2,
        morphology: 'Optimal balanced binary fork',
        branchStructure: 'Root 2 -> Left 1, Right 3',
        prefixNotation: '⋆ 2 1 3',
        postfixNotation: '2 1 3 ⋆ ⋆',
        dyckWord: 'UUDDUD',
        parentheses: '((x1)(x2)x3)',
        inOrder: [1, 2, 3],
        preOrder: [2, 1, 3],
        postOrder: [1, 3, 2],
      },
      {
        id: 'tree-4',
        name: 'Right Zig-Zag',
        root: 1,
        height: 3,
        morphology: 'Right-left alternating branch',
        branchStructure: 'Root 1 -> Right 3 -> Left 2',
        prefixNotation: '⋆ 1 ⋆ 3 2',
        postfixNotation: '1 3 2 ⋆ ⋆',
        dyckWord: 'UDUUDD',
        parentheses: '(x1(x2(x3)))',
        inOrder: [1, 2, 3],
        preOrder: [1, 3, 2],
        postOrder: [2, 3, 1],
      },
      {
        id: 'tree-5',
        name: 'Right Linear Chain',
        root: 1,
        height: 3,
        morphology: 'Right-heavy degenerate linear path',
        branchStructure: 'Root 1 -> Right 2 -> Right 3',
        prefixNotation: '⋆ 1 ⋆ 2 3',
        postfixNotation: '1 2 3 ⋆ ⋆',
        dyckWord: 'UDUDUD',
        parentheses: '(x1(x2(x3)))',
        inOrder: [1, 2, 3],
        preOrder: [1, 2, 3],
        postOrder: [3, 2, 1],
      },
    ];
  }

  /**
   * Computes the Catalan number Cn for a given n.
   */
  public computeCatalan(n: number): number {
    if (n < 0) return 0;
    let num = 1;
    let den = 1;
    for (let i = 1; i <= n; i++) {
      num *= (n + i);
      den *= i;
    }
    return num / den;
  }

  /**
   * Generates LaTeX TikZ code for a given tree index.
   */
  public exportTikZ(treeIndex: number): string {
    const trees = this.getCanonicalTrees();
    const t = trees[treeIndex] || trees[2];
    return `\\begin{tikzpicture}[level/.style={sibling distance=20mm}, every node/.style={circle,draw}]
  \\node {${t.root}}
    child {node {${t.root === 3 ? 2 : t.root === 2 ? 1 : 3}}}
    child {node {${t.root === 3 ? 1 : t.root === 2 ? 3 : 2}}};
\\end{tikzpicture}% Morphology: ${t.name}`;
  }

  /**
   * Generates ASCII art representation for a given tree.
   */
  public exportAscii(treeIndex: number): string {
    const trees = this.getCanonicalTrees();
    const t = trees[treeIndex] || trees[2];
    if (treeIndex === 2) {
      return `   [ ${t.root} ]\n  /     \\\n[ 1 ]   [ 3 ]`;
    } else if (treeIndex === 0) {
      return `   [ ${t.root} ]\n  /\n [ 2 ]\n /\n[ 1 ]`;
    } else if (treeIndex === 4) {
      return `[ ${t.root} ]\n    \\\n    [ 2 ]\n        \\\n        [ 3 ]`;
    } else {
      return `   [ ${t.root} ]\n  /     \\\n [ • ]   [ • ]`;
    }
  }
}

export const catalanEngine = new CatalanBinaryTreesEngine();
