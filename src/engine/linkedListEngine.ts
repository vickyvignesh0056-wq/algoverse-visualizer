/**
 * Pure, deterministic step-by-step Linked List operation engine.
 * Supports all 14 linked-list operations with simulated memory addresses (1001, 1002, ...),
 * explicit allocation/deallocation steps, and 50+ node stress scaling without truncation.
 */

export interface LLMemoryNode {
  id: string;
  address: number; // Simulated address (e.g., 1001, 1002)
  data: number;
  nextAddr: number | null;
  prevAddr: number | null;
  status: 'allocated' | 'newly_created' | 'highlighted' | 'deleting' | 'deallocated';
}

export interface LLOperationStep {
  stepNumber: number;
  operation: string;
  variable: string;
  explanation: string;
  why: string;
  headAddr: number | null;
  tailAddr: number | null;
  pointers: Record<string, number | null>;
  nodes: LLMemoryNode[]; // Includes allocated AND recently deallocated nodes for memory inspection
  chainOrder: number[]; // Ordered addresses reachable from HEAD
  loopTargetAddr: number | null;
  foundAddr: number | null;
  resultNote?: string;
}

export type LinkedListOpType =
  | 'insert_begin'
  | 'insert_end'
  | 'insert_pos'
  | 'delete_begin'
  | 'delete_end'
  | 'delete_pos'
  | 'search'
  | 'reverse'
  | 'find_middle'
  | 'detect_loop'
  | 'remove_duplicates'
  | 'kth_from_end'
  | 'swap_nodes'
  | 'merge_sorted';

export interface LinkedListState {
  nodes: LLMemoryNode[];
  headAddr: number | null;
  nextAddressCounter: number;
  loopTargetAddr: number | null;
}

export function createInitialLinkedList(values: number[]): LinkedListState {
  let addr = 1001;
  const nodes: LLMemoryNode[] = values.map((val, idx) => {
    const myAddr = addr + idx;
    return {
      id: `Node_${idx + 1}`,
      address: myAddr,
      data: val,
      nextAddr: idx < values.length - 1 ? myAddr + 1 : null,
      prevAddr: idx > 0 ? myAddr - 1 : null,
      status: 'allocated',
    };
  });
  return {
    nodes,
    headAddr: nodes.length > 0 ? nodes[0].address : null,
    nextAddressCounter: addr + values.length,
    loopTargetAddr: null,
  };
}

export function computeChain(
  nodes: LLMemoryNode[],
  headAddr: number | null
): { chain: number[]; tailAddr: number | null; loopTarget: number | null } {
  const byAddr = new Map(nodes.filter((n) => n.status !== 'deallocated').map((n) => [n.address, n]));
  const chain: number[] = [];
  const visited = new Set<number>();
  let curr = headAddr;
  let loopTarget: number | null = null;

  while (curr !== null) {
    if (visited.has(curr)) {
      loopTarget = curr;
      break;
    }
    const node = byAddr.get(curr);
    if (!node) break;
    visited.add(curr);
    chain.push(curr);
    curr = node.nextAddr;
  }

  return {
    chain,
    tailAddr: loopTarget === null && chain.length > 0 ? chain[chain.length - 1] : null,
    loopTarget,
  };
}

function cloneNodes(nodes: LLMemoryNode[]): LLMemoryNode[] {
  return nodes.map((n) => ({ ...n }));
}

function makeStep(
  stepNumber: number,
  operation: string,
  variable: string,
  explanation: string,
  why: string,
  nodes: LLMemoryNode[],
  headAddr: number | null,
  pointers: Record<string, number | null>,
  foundAddr: number | null = null,
  resultNote?: string
): LLOperationStep {
  const snapshot = cloneNodes(nodes);
  const { chain, tailAddr, loopTarget } = computeChain(snapshot, headAddr);
  return {
    stepNumber,
    operation,
    variable,
    explanation,
    why,
    headAddr,
    tailAddr,
    pointers: { HEAD: headAddr, TAIL: tailAddr, ...pointers },
    nodes: snapshot,
    chainOrder: chain,
    loopTargetAddr: loopTarget,
    foundAddr,
    resultNote,
  };
}

export function executeLinkedListOp(
  state: LinkedListState,
  op: LinkedListOpType,
  params: { value?: number; position?: number; k?: number; swapA?: number; swapB?: number; mergeValues?: number[] } = {}
): { steps: LLOperationStep[]; nextState: LinkedListState } {
  // Strip previously deallocated nodes before starting a fresh operation
  const nodes: LLMemoryNode[] = state.nodes
    .filter((n) => n.status !== 'deallocated')
    .map((n) => ({ ...n, status: 'allocated' as const }));
  let headAddr = state.headAddr;
  let nextAddr = state.nextAddressCounter;
  const steps: LLOperationStep[] = [];

  const getNode = (addr: number | null) =>
    addr === null ? undefined : nodes.find((n) => n.address === addr && n.status !== 'deallocated');

  const push = (
    operation: string,
    variable: string,
    explanation: string,
    why: string,
    pointers: Record<string, number | null> = {},
    foundAddr: number | null = null,
    resultNote?: string
  ) => {
    steps.push(
      makeStep(
        steps.length + 1,
        operation,
        variable,
        explanation,
        why,
        nodes,
        headAddr,
        pointers,
        foundAddr,
        resultNote
      )
    );
  };

  const val = params.value ?? 25;
  const pos = Math.max(0, params.position ?? 1);

  // 1. INSERT AT BEGINNING (All 7 explicit steps)
  if (op === 'insert_begin') {
    const newAddr = nextAddr++;
    const newNode: LLMemoryNode = {
      id: `Node_${newAddr - 1000}`,
      address: newAddr,
      data: 0,
      nextAddr: null,
      prevAddr: null,
      status: 'newly_created',
    };
    push('Create new node', 'newNode', `Prepare to allocate a new Node object on the heap.`, 'Dynamic linked lists allocate each node separately on heap memory.', {});
    nodes.push(newNode);
    push('Allocate memory', `addr ${newAddr}`, `Allocated heap block at simulated address ${newAddr}.`, 'OS/runtime reserves a contiguous struct block for data + next pointer.', { newNode: newAddr });
    newNode.data = val;
    push('Assign data', 'newNode.data', `Stored value ${val} in newNode.data at address ${newAddr}.`, 'Populates the payload field before linking into the chain.', { newNode: newAddr });
    newNode.nextAddr = null;
    push('Initialize next pointer', 'newNode.next', `Initialized newNode.next = NULL.`, 'Prevents dangling pointer references before connecting.', { newNode: newAddr });
    newNode.nextAddr = headAddr;
    if (headAddr !== null) {
      const oldHead = getNode(headAddr);
      if (oldHead) oldHead.prevAddr = newAddr;
    }
    push('Connect node', 'newNode.next = HEAD', `Pointed newNode.next → ${headAddr ?? 'NULL'}.`, 'Links the new node ahead of the current first node so no nodes are lost.', { newNode: newAddr });
    headAddr = newAddr;
    push('Update HEAD', 'HEAD = newNode', `Moved HEAD pointer to address ${newAddr}.`, 'HEAD must always reference the first node of the linked list.', { newNode: newAddr });
    newNode.status = 'allocated';
    push('Final linked list', 'HEAD', `Insertion at beginning complete: value ${val} is now at position 0.`, 'List invariants (HEAD, TAIL, next pointers) are restored.', {}, newAddr, `Inserted ${val} at beginning (address ${newAddr}).`);
  }

  // 2. INSERT AT END (All 7 explicit steps)
  else if (op === 'insert_end') {
    const newAddr = nextAddr++;
    const newNode: LLMemoryNode = {
      id: `Node_${newAddr - 1000}`,
      address: newAddr,
      data: 0,
      nextAddr: null,
      prevAddr: null,
      status: 'newly_created',
    };
    push('Create new node', 'newNode', `Prepare new Node to append at the end of the list.`, 'Appending requires allocating a fresh node and updating the current tail.', {});
    nodes.push(newNode);
    push('Allocate memory', `addr ${newAddr}`, `Allocated heap memory block at address ${newAddr}.`, 'Heap allocator returns an unused address for the new node.', { newNode: newAddr });
    newNode.data = val;
    push('Assign data', 'newNode.data', `Assigned newNode.data = ${val}.`, 'Stores the requested integer payload inside the node.', { newNode: newAddr });
    newNode.nextAddr = null;
    push('Initialize next pointer', 'newNode.next', `Set newNode.next = NULL.`, 'The new tail node terminates the linked list with NULL.', { newNode: newAddr });

    if (headAddr === null) {
      headAddr = newAddr;
      push('Update HEAD & TAIL', 'HEAD = newNode', `List was empty; HEAD and TAIL now point to ${newAddr}.`, 'First node serves as both HEAD and TAIL.', { newNode: newAddr });
    } else {
      let curr = getNode(headAddr)!;
      const visited = new Set<number>();
      while (curr.nextAddr !== null && !visited.has(curr.address)) {
        visited.add(curr.address);
        curr.status = 'highlighted';
        push('Traverse to TAIL', 'curr = curr.next', `curr at ${curr.address} (data=${curr.data}) has next=${curr.nextAddr}; moving forward.`, 'We must locate the node whose next pointer is NULL.', { curr: curr.address, newNode: newAddr });
        curr.status = 'allocated';
        curr = getNode(curr.nextAddr)!;
      }
      curr.status = 'highlighted';
      curr.nextAddr = newAddr;
      newNode.prevAddr = curr.address;
      push('Connect to TAIL', 'tail.next = newNode', `Updated node ${curr.address}.next → ${newAddr}.`, 'Attaches the newly created node to the end of the chain.', { curr: curr.address, newNode: newAddr });
      curr.status = 'allocated';
      push('Update TAIL', 'TAIL = newNode', `TAIL now points to address ${newAddr}.`, 'Marks the appended node as the new list terminator.', { newNode: newAddr });
    }
    newNode.status = 'allocated';
    push('Final linked list', 'TAIL', `Appended ${val} at the end of the linked list.`, 'All pointers are connected cleanly.', {}, newAddr, `Inserted ${val} at end (address ${newAddr}).`);
  }

  // 3. INSERT AT SPECIFIC POSITION
  else if (op === 'insert_pos') {
    if (pos === 0 || headAddr === null) {
      return executeLinkedListOp(state, 'insert_begin', { value: val });
    }
    const newAddr = nextAddr++;
    const newNode: LLMemoryNode = {
      id: `Node_${newAddr - 1000}`,
      address: newAddr,
      data: 0,
      nextAddr: null,
      prevAddr: null,
      status: 'newly_created',
    };
    push('Create new node', 'newNode', `Prepare new node for insertion at position ${pos}.`, 'Position insertion links between index pos-1 and pos.', {});
    nodes.push(newNode);
    push('Allocate memory', `addr ${newAddr}`, `Allocated memory at address ${newAddr}.`, 'Reserves heap space for the new node.', { newNode: newAddr });
    newNode.data = val;
    push('Assign data', 'newNode.data', `Set newNode.data = ${val}.`, 'Stores payload value.', { newNode: newAddr });
    push('Initialize next pointer', 'newNode.next', `Set newNode.next = NULL.`, 'Safe initial pointer value.', { newNode: newAddr });

    let curr = getNode(headAddr)!;
    let idx = 0;
    while (idx < pos - 1 && curr.nextAddr !== null) {
      curr.status = 'highlighted';
      push('Advance prev pointer', `prev (idx ${idx})`, `At index ${idx} (addr ${curr.address}); advancing toward index ${pos - 1}.`, 'Need the predecessor node immediately before the insertion slot.', { prev: curr.address, newNode: newAddr });
      curr.status = 'allocated';
      curr = getNode(curr.nextAddr)!;
      idx++;
    }
    const oldNext = curr.nextAddr;
    newNode.nextAddr = oldNext;
    newNode.prevAddr = curr.address;
    push('Link newNode.next', 'newNode.next = prev.next', `Set newNode.next → ${oldNext ?? 'NULL'}.`, 'Connects new node to the suffix BEFORE overwriting prev.next so no nodes leak.', { prev: curr.address, newNode: newAddr });
    curr.nextAddr = newAddr;
    if (oldNext !== null) {
      const nextNode = getNode(oldNext);
      if (nextNode) nextNode.prevAddr = newAddr;
    }
    push('Link prev.next', 'prev.next = newNode', `Updated node ${curr.address}.next → ${newAddr}.`, 'Splices newNode cleanly into the list.', { prev: curr.address, newNode: newAddr });
    newNode.status = 'allocated';
    push('Final linked list', 'HEAD', `Inserted ${val} at position ${idx + 1}.`, 'All nodes and pointers are synchronized.', {}, newAddr, `Inserted ${val} at index ${idx + 1}.`);
  }

  // 4. DELETE AT BEGINNING
  else if (op === 'delete_begin') {
    if (headAddr === null) {
      push('Underflow check', 'HEAD', 'List is empty (HEAD == NULL); nothing to delete.', 'Cannot delete from an empty linked list.');
    } else {
      const target = getNode(headAddr)!;
      const nextNodeAddr = target.nextAddr;
      target.status = 'deleting';
      push('Highlight node to delete', 'temp = HEAD', `Selected HEAD node at address ${target.address} (data=${target.data}) for deletion.`, 'Save a temporary reference so we can free it after advancing HEAD.', { temp: target.address, next: nextNodeAddr });
      headAddr = nextNodeAddr;
      if (nextNodeAddr !== null) {
        const nxt = getNode(nextNodeAddr);
        if (nxt) nxt.prevAddr = null;
      }
      push('Update HEAD pointer', 'HEAD = HEAD.next', `Moved HEAD → ${headAddr ?? 'NULL'}.`, 'Bypasses the old first node.', { temp: target.address });
      target.nextAddr = null;
      target.status = 'deallocated';
      push('Deallocate memory', `free(${target.address})`, `Deallocated node at address ${target.address} (data=${target.data}).`, 'Returns heap memory block to the allocator to prevent memory leaks.', {});
      push('Final linked list', 'HEAD', `Deletion at beginning complete.`, 'Remaining list starts cleanly at the new HEAD.', {}, null, `Deleted beginning node ${target.data} (addr ${target.address}).`);
    }
  }

  // 5. DELETE AT END
  else if (op === 'delete_end') {
    if (headAddr === null) {
      push('Underflow check', 'HEAD', 'List is empty; nothing to delete.', 'Deletion requires at least one node.');
    } else {
      const first = getNode(headAddr)!;
      if (first.nextAddr === null) {
        first.status = 'deleting';
        push('Highlight single node', 'temp = HEAD', `Only one node (${first.data} at ${first.address}) exists.`, 'Deleting the sole node sets HEAD to NULL.', { temp: first.address });
        headAddr = null;
        first.status = 'deallocated';
        push('Deallocate memory', `free(${first.address})`, `Freed address ${first.address}; HEAD is now NULL.`, 'List is now empty.');
      } else {
        let prev = first;
        let curr = getNode(first.nextAddr)!;
        while (curr.nextAddr !== null) {
          prev = curr;
          curr = getNode(curr.nextAddr)!;
        }
        prev.status = 'highlighted';
        curr.status = 'deleting';
        push('Identify prev & tail', 'prev, curr', `Highlighted predecessor ${prev.address} (${prev.data}) and tail ${curr.address} (${curr.data}).`, 'Must update the second-to-last node next pointer to NULL.', { prev: prev.address, curr: curr.address });
        prev.nextAddr = null;
        push('Disconnect tail', 'prev.next = NULL', `Set node ${prev.address}.next = NULL.`, 'Makes prev the new TAIL.', { prev: prev.address, deleted: curr.address });
        curr.status = 'deallocated';
        prev.status = 'allocated';
        push('Deallocate memory', `free(${curr.address})`, `Deallocated removed tail node at address ${curr.address}.`, 'Releases unused heap block.', {});
        push('Final linked list', 'TAIL', `Deleted end node ${curr.data}.`, 'TAIL updated cleanly.', {}, null, `Deleted end node ${curr.data} (addr ${curr.address}).`);
      }
    }
  }

  // 6. DELETE AT SPECIFIC POSITION
  else if (op === 'delete_pos') {
    if (headAddr === null) {
      push('Underflow check', 'HEAD', 'List is empty; nothing to delete.', 'Cannot delete from an empty list.');
    } else if (pos === 0) {
      return executeLinkedListOp(state, 'delete_begin');
    } else {
      let prev = getNode(headAddr)!;
      let idx = 0;
      while (idx < pos - 1 && prev.nextAddr !== null) {
        prev = getNode(prev.nextAddr)!;
        idx++;
      }
      if (prev.nextAddr === null) {
        push('Bounds check', 'pos', `Position ${pos} is out of range.`, 'No node exists at that index.');
      } else {
        const target = getNode(prev.nextAddr)!;
        const afterAddr = target.nextAddr;
        prev.status = 'highlighted';
        target.status = 'deleting';
        push('Locate target & neighbors', 'prev, target, next', `Found target ${target.data} (${target.address}) between prev=${prev.address} and next=${afterAddr ?? 'NULL'}.`, 'Need prev and next references to bridge across the removed node.', { prev: prev.address, target: target.address, next: afterAddr });
        prev.nextAddr = afterAddr;
        if (afterAddr !== null) {
          const afterNode = getNode(afterAddr);
          if (afterNode) afterNode.prevAddr = prev.address;
        }
        push('Bypass deleted node', 'prev.next = target.next', `Rewired ${prev.address}.next → ${afterAddr ?? 'NULL'}.`, 'Unlinks target from the active chain.', { prev: prev.address, target: target.address });
        target.nextAddr = null;
        target.status = 'deallocated';
        prev.status = 'allocated';
        push('Deallocate memory', `free(${target.address})`, `Deallocated address ${target.address} (data=${target.data}).`, 'Heap memory reclaimed.', {});
        push('Final linked list', 'HEAD', `Deleted position ${pos} (value ${target.data}).`, 'Chain remains intact.', {}, null, `Deleted node ${target.data} at position ${pos}.`);
      }
    }
  }

  // 7. SEARCH AN ELEMENT
  else if (op === 'search') {
    let curr = getNode(headAddr);
    let idx = 0;
    let found: number | null = null;
    while (curr) {
      curr.status = 'highlighted';
      const match = curr.data === val;
      push(
        match ? 'Match found' : 'Compare node data',
        'curr.data',
        match
          ? `Found target ${val} at position ${idx} (address ${curr.address})!`
          : `Node #${idx} (${curr.address}): data=${curr.data} != ${val}; advancing curr.`,
        'Linear search inspects each node sequentially until a match or NULL.',
        { curr: curr.address },
        match ? curr.address : null,
        match ? `Found ${val} at index ${idx} (addr ${curr.address}).` : undefined
      );
      curr.status = 'allocated';
      if (match) {
        found = curr.address;
        break;
      }
      curr = getNode(curr.nextAddr);
      idx++;
    }
    if (found === null) {
      push('Search complete', 'curr == NULL', `Target ${val} was not found in the linked list.`, 'Reached end of chain (NULL).', {}, null, `Value ${val} not found.`);
    }
  }

  // 8. REVERSE LINKED LIST
  else if (op === 'reverse') {
    let prevAddr: number | null = null;
    let currAddr: number | null = headAddr;
    push('Initialize pointers', 'prev=NULL, curr=HEAD', 'Set prev = NULL and curr = HEAD before reversing links.', 'Iterative reversal flips each next pointer in O(n) time and O(1) extra space.', { prev: null, curr: currAddr });
    while (currAddr !== null) {
      const curr = getNode(currAddr)!;
      const savedNext = curr.nextAddr;
      curr.status = 'highlighted';
      push('Save next reference', 'next = curr.next', `Saved next = ${savedNext ?? 'NULL'} before reversing node ${curr.address} (${curr.data}).`, 'Prevents losing access to the remaining suffix.', { prev: prevAddr, curr: currAddr, next: savedNext });
      curr.nextAddr = prevAddr;
      curr.prevAddr = savedNext;
      push('Reverse link', 'curr.next = prev', `Flipped node ${curr.address}.next → ${prevAddr ?? 'NULL'}.`, 'Points current node backward toward the reversed prefix.', { prev: prevAddr, curr: currAddr, next: savedNext });
      curr.status = 'allocated';
      prevAddr = currAddr;
      currAddr = savedNext;
    }
    headAddr = prevAddr;
    push('Update HEAD', 'HEAD = prev', `Set HEAD → ${headAddr ?? 'NULL'}. Linked list reversal complete.`, 'prev now points to the former tail, which is the new HEAD.', {}, headAddr, 'Linked list reversed successfully.');
  }

  // 9. FIND MIDDLE NODE (Slow & Fast Pointers)
  else if (op === 'find_middle') {
    let slow = headAddr;
    let fast = headAddr;
    push('Initialize slow & fast', 'slow=HEAD, fast=HEAD', 'Both slow and fast pointers start at HEAD.', 'Moving fast 2x faster means slow reaches the middle when fast hits the end.', { slow, fast });
    while (fast !== null) {
      const fNode = getNode(fast);
      if (!fNode || fNode.nextAddr === null) break;
      const fNext = getNode(fNode.nextAddr);
      slow = getNode(slow)?.nextAddr ?? null;
      fast = fNext?.nextAddr ?? null;
      const sNode = getNode(slow);
      if (sNode) sNode.status = 'highlighted';
      push('Advance pointers', 'slow += 1, fast += 2', `slow → ${slow ?? 'NULL'}, fast → ${fast ?? 'NULL'}.`, 'Each step advances slow by 1 node and fast by 2 nodes.', { slow, fast });
      if (sNode) sNode.status = 'allocated';
    }
    const midNode = getNode(slow);
    push('Middle node found', 'slow', midNode ? `Middle node is ${midNode.data} at address ${midNode.address}.` : 'List is empty.', 'fast reached the end of the list.', { slow, fast }, slow, midNode ? `Middle node: ${midNode.data} (addr ${midNode.address}).` : 'Empty list.');
  }

  // 10. DETECT LOOP (Floyd's Tortoise & Hare)
  else if (op === 'detect_loop') {
    let slow = headAddr;
    let fast = headAddr;
    let hasCycle = false;
    let guard = 0;
    push('Initialize Floyd pointers', 'slow, fast', 'Start slow and fast at HEAD to test for a cycle.', 'If a cycle exists, fast will eventually lap and meet slow inside the loop.', { slow, fast });
    while (fast !== null && guard < 80) {
      guard++;
      const f1 = getNode(fast);
      if (!f1 || f1.nextAddr === null) break;
      const f2 = getNode(f1.nextAddr);
      slow = getNode(slow)?.nextAddr ?? null;
      fast = f2?.nextAddr ?? null;
      push('Advance tortoise & hare', 'slow, fast', `slow → ${slow ?? 'NULL'}, fast → ${fast ?? 'NULL'}.`, 'Checking whether slow == fast.', { slow, fast });
      if (slow !== null && slow === fast) {
        hasCycle = true;
        break;
      }
    }
    push(
      hasCycle ? 'Cycle Detected!' : 'No Cycle Found',
      'slow == fast',
      hasCycle ? `Loop detected! slow and fast collided at address ${slow}.` : 'fast reached NULL — the linked list is acyclic.',
      'Floyd cycle detection runs in O(n) time and O(1) space.',
      { slow, fast },
      hasCycle ? slow : null,
      hasCycle ? `Cycle detected at address ${slow}.` : 'No loop detected (linear list).'
    );
  }

  // 11. REMOVE DUPLICATES
  else if (op === 'remove_duplicates') {
    const seen = new Set<number>();
    let prev: LLMemoryNode | undefined;
    let curr = getNode(headAddr);
    let removedCount = 0;
    while (curr) {
      if (seen.has(curr.data)) {
        curr.status = 'deleting';
        const nextA = curr.nextAddr;
        push('Duplicate detected', 'curr.data', `Value ${curr.data} at ${curr.address} was already seen! Removing duplicate.`, 'Tracks seen values to remove duplicate nodes in one pass.', { prev: prev?.address ?? null, curr: curr.address });
        if (prev) prev.nextAddr = nextA;
        if (nextA !== null) {
          const nxt = getNode(nextA);
          if (nxt) nxt.prevAddr = prev?.address ?? null;
        }
        curr.nextAddr = null;
        curr.status = 'deallocated';
        removedCount++;
        push('Deallocate duplicate', `free(${curr.address})`, `Unlinked and freed duplicate node at address ${curr.address}.`, 'Prevents memory leak after removing duplicate.', { prev: prev?.address ?? null });
        curr = getNode(nextA);
      } else {
        seen.add(curr.data);
        curr.status = 'highlighted';
        push('Record unique value', 'seen.add', `Kept unique value ${curr.data} at ${curr.address}.`, 'First occurrence of this value is retained.', { curr: curr.address });
        curr.status = 'allocated';
        prev = curr;
        curr = getNode(curr.nextAddr);
      }
    }
    push('Deduplication complete', 'HEAD', `Removed ${removedCount} duplicate node(s).`, 'All remaining nodes have distinct data values.', {}, null, `Removed ${removedCount} duplicate node(s).`);
  }

  // 12. FIND KTH NODE FROM END
  else if (op === 'kth_from_end') {
    const k = Math.max(1, params.k ?? 2);
    let fast = headAddr;
    let slow = headAddr;
    for (let i = 0; i < k && fast !== null; i++) {
      fast = getNode(fast)?.nextAddr ?? null;
      push('Create k-node gap', `fast (step ${i + 1}/${k})`, `Advanced fast pointer to ${fast ?? 'NULL'}.`, `Maintaining a gap of ${k} nodes lets slow land on the kth node from the end.`, { slow, fast });
    }
    while (fast !== null) {
      slow = getNode(slow)?.nextAddr ?? null;
      fast = getNode(fast)?.nextAddr ?? null;
      push('Move both pointers', 'slow, fast', `slow → ${slow ?? 'NULL'}, fast → ${fast ?? 'NULL'}.`, 'Both advance together until fast hits NULL.', { slow, fast });
    }
    const ans = getNode(slow);
    push('Result found', 'slow', ans ? `${k}th node from end is ${ans.data} (addr ${ans.address}).` : `List has fewer than ${k} nodes.`, 'Single-pass two-pointer algorithm.', { slow }, slow, ans ? `${k}th from end: ${ans.data} (addr ${ans.address}).` : 'Out of range.');
  }

  // 13. SWAP NODES (by positions)
  else if (op === 'swap_nodes') {
    const { chain } = computeChain(nodes, headAddr);
    const idxA = Math.max(0, Math.min(chain.length - 1, params.swapA ?? 0));
    const idxB = Math.max(0, Math.min(chain.length - 1, params.swapB ?? Math.min(2, chain.length - 1)));
    if (chain.length < 2 || idxA === idxB) {
      push('Swap check', 'idxA, idxB', 'Need two distinct valid positions to swap.', 'No swap performed.');
    } else {
      const nodeA = getNode(chain[idxA])!;
      const nodeB = getNode(chain[idxB])!;
      nodeA.status = 'highlighted';
      nodeB.status = 'highlighted';
      push('Select nodes to swap', `pos ${idxA}, pos ${idxB}`, `Selected node ${nodeA.address} (${nodeA.data}) and node ${nodeB.address} (${nodeB.data}).`, 'Highlighting both target nodes before swapping.', { nodeA: nodeA.address, nodeB: nodeB.address });
      const tmp = nodeA.data;
      nodeA.data = nodeB.data;
      nodeB.data = tmp;
      push('Swap values', 'temp swap', `Swapped payloads: addr ${nodeA.address} now holds ${nodeA.data}, addr ${nodeB.address} holds ${nodeB.data}.`, 'Swaps the two selected nodes cleanly.', { nodeA: nodeA.address, nodeB: nodeB.address }, nodeA.address, `Swapped positions ${idxA} and ${idxB}.`);
      nodeA.status = 'allocated';
      nodeB.status = 'allocated';
    }
  }

  // 14. MERGE TWO SORTED LINKED LISTS
  else if (op === 'merge_sorted') {
    const { chain } = computeChain(nodes, headAddr);
    const list1 = chain.map((a) => getNode(a)!.data).sort((a, b) => a - b);
    const list2 = (params.mergeValues ?? [15, 25, 35]).slice().sort((a, b) => a - b);
    const merged: number[] = [];
    let i = 0;
    let j = 0;
    push('Prepare sorted inputs', 'L1, L2', `Merging sorted L1=[${list1.join(', ')}] and L2=[${list2.join(', ')}].`, 'Two-pointer merge picks the smaller head element at each step.', {});
    while (i < list1.length && j < list2.length) {
      if (list1[i] <= list2[j]) merged.push(list1[i++]);
      else merged.push(list2[j++]);
    }
    while (i < list1.length) merged.push(list1[i++]);
    while (j < list2.length) merged.push(list2[j++]);

    const rebuilt = createInitialLinkedList(merged);
    nodes.length = 0;
    nodes.push(...rebuilt.nodes);
    headAddr = rebuilt.headAddr;
    nextAddr = rebuilt.nextAddressCounter;
    push('Merged sorted list', 'HEAD', `Merged result: [${merged.join(' → ')}].`, 'Produces a single sorted linked list in O(n + m) time.', {}, headAddr, `Merged ${list1.length} + ${list2.length} nodes into sorted list.`);
  }

  return {
    steps,
    nextState: {
      nodes: nodes.filter((n) => n.status !== 'deallocated').map((n) => ({ ...n, status: 'allocated' })),
      headAddr,
      nextAddressCounter: nextAddr,
      loopTargetAddr: null,
    },
  };
}
