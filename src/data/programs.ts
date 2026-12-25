import type { SourceFile, SupportedLanguage } from '../../shared/schema';

export interface CodeTemplate {
  id: string;
  title: string;
  category: string;
  language: SupportedLanguage;
  description: string;
  files: SourceFile[];
  defaultWatches?: string[];
}

export const CODE_TEMPLATES: CodeTemplate[] = [
  {
    id: 'py-binary-search',
    title: 'Binary Search & Array Pointers',
    category: 'Searching & Loops',
    language: 'python',
    description: 'Traces real array indexing, loop iterations, branch decisions, and low/mid/high pointers.',
    defaultWatches: ['arr[mid]', 'low <= high', 'mid'],
    files: [
      {
        name: 'main.py',
        content: `def binary_search(arr, target):
    low = 0
    high = len(arr) - 1

    while low <= high:
        mid = (low + high) // 2
        val = arr[mid]
        if val == target:
            return mid
        elif val < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1

if __name__ == "__main__":
    numbers = [4, 11, 18, 25, 31, 42, 56, 68]
    target = 42
    found_idx = binary_search(numbers, target)
    print(f"Found {target} at index {found_idx}")
`,
      },
    ],
  },
  {
    id: 'py-live-stdin',
    title: 'Interactive Dynamic STDIN Handshake',
    category: 'Live STDIN Protocol',
    language: 'python',
    description: 'Demonstrates non-blocking WebSocket STDIN_WAIT pausing mid-execution for multiple live user inputs.',
    defaultWatches: ['len(nums)', 'total'],
    files: [
      {
        name: 'main.py',
        content: `def analyze_scores():
    count = int(input("Enter number of scores"))
    raw = input("Enter space-separated integers")
    nums = [int(x) for x in raw.split()[:count]]

    total = 0
    highest = nums[0] if nums else 0
    for score in nums:
        total += score
        if score > highest:
            highest = score

    avg = round(total / len(nums), 2) if nums else 0
    print(f"Count={len(nums)}, Sum={total}, Max={highest}, Avg={avg}")
    return total

if __name__ == "__main__":
    result = analyze_scores()
`,
      },
    ],
  },
  {
    id: 'py-linked-list',
    title: 'Singly Linked List & Heap References',
    category: 'Data Structures & Memory',
    language: 'python',
    description: 'Builds Node objects on the heap and visualizes real .next pointer chains automatically.',
    defaultWatches: ['curr.data', 'head.next.data'],
    files: [
      {
        name: 'main.py',
        content: `class Node:
    def __init__(self, data):
        self.data = data
        self.next = None

def build_list(values):
    head = None
    tail = None
    for v in values:
        node = Node(v)
        if head is None:
            head = node
            tail = node
        else:
            tail.next = node
            tail = node
    return head

if __name__ == "__main__":
    head = build_list([10, 20, 30, 40])
    curr = head
    total = 0
    while curr is not None:
        total += curr.data
        curr = curr.next
    print("Linked List Sum:", total)
`,
      },
    ],
  },
  {
    id: 'py-bst-tree',
    title: 'Binary Search Tree & Recursion',
    category: 'Trees & Recursion',
    language: 'python',
    description: 'Inserts nodes into a BST and traces recursive inorder traversal on the live call stack.',
    defaultWatches: ['node.val'],
    files: [
      {
        name: 'main.py',
        content: `class TreeNode:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None

def insert(root, val):
    if root is None:
        return TreeNode(val)
    if val < root.val:
        root.left = insert(root.left, val)
    else:
        root.right = insert(root.right, val)
    return root

def inorder(node, out):
    if node is None:
        return
    inorder(node.left, out)
    out.append(node.val)
    inorder(node.right, out)

if __name__ == "__main__":
    root = None
    for x in [25, 15, 35, 10, 20, 30]:
        root = insert(root, x)
    ordered = []
    inorder(root, ordered)
    print("Inorder:", ordered)
`,
      },
    ],
  },
  {
    id: 'py-multifile',
    title: 'Multi-File Entry Point & Module Import',
    category: 'Multi-File Project',
    language: 'python',
    description: 'Auto-detects main.py entry point across multiple modules and traces cross-file calls.',
    defaultWatches: ['scores[0]', 'avg'],
    files: [
      {
        name: 'main.py',
        content: `from metrics import compute_mean, classify_grade

if __name__ == "__main__":
    scores = [78, 86, 92, 84]
    avg = compute_mean(scores)
    grade = classify_grade(avg)
    print(f"Average: {avg} -> Grade: {grade}")
`,
      },
      {
        name: 'metrics.py',
        content: `def compute_mean(values):
    total = 0
    for v in values:
        total += v
    return total / len(values)

def classify_grade(avg):
    if avg >= 90:
        return "A"
    elif avg >= 80:
        return "B"
    return "C"
`,
      },
    ],
  },
  {
    id: 'cpp-native',
    title: 'C++ Array Prefix Sum (GCC/G++ Native)',
    category: 'C++ Native Execution',
    language: 'cpp',
    description: 'Compiles with real g++ -g -O0 and runs natively on the server.',
    files: [
      {
        name: 'main.cpp',
        content: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> nums = {3, 7, 2, 9, 5};
    std::vector<int> prefix(nums.size(), 0);
    int running = 0;

    for (size_t i = 0; i < nums.size(); ++i) {
        running += nums[i];
        prefix[i] = running;
        std::cout << "prefix[" << i << "] = " << prefix[i] << "\\n";
    }
    return 0;
}
`,
      },
    ],
  },
  {
    id: 'java-entry',
    title: 'Java Multi-Class & Live Scanner STDIN',
    category: 'Java Live Execution',
    language: 'java',
    description: 'Traces multi-class Java execution line-by-line with live WebSocket Scanner STDIN handshake.',
    files: [
      {
        name: 'Main.java',
        content: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        int sum = 0;
        for (int i = 1; i <= n; i++) {
            sum += i;
        }
        System.out.println("Sum = " + sum + ", Square = " + Helper.square(n));
    }
}
`,
      },
      {
        name: 'Helper.java',
        content: `public class Helper {
    public static int square(int x) {
        return x * x;
    }
}
`,
      },
    ],
  },
  {
    id: 'java-merge-sort-ll',
    title: 'Java Merge Sort Linked List (class Solution)',
    category: 'Java Data Structures',
    language: 'java',
    description: 'Recursively splits and merges a Java linked list without main() using the Auto Example Driver.',
    files: [
      {
        name: 'Main.java',
        content: `class Solution {

    public Node sortList(Node head) {
        // Base condition
        if (head == null || head.next == null) {
            return head;
        }

        // Find middle
        Node slow = head;
        Node fast = head;
        while (fast.next != null && fast.next.next != null) {
            slow = slow.next;
            fast = fast.next.next;
        }

        // Divide into two halves
        Node second = slow.next;
        slow.next = null;

        // Sort both halves
        Node left = sortList(head);
        Node right = sortList(second);

        // Merge sorted halves
        return merge(left, right);
    }

    Node merge(Node left, Node right) {
        Node dummy = new Node(-1);
        Node tail = dummy;

        while (left != null && right != null) {
            if (left.data <= right.data) {
                tail.next = left;
                left = left.next;
            } else {
                tail.next = right;
                right = right.next;
            }
            tail = tail.next;
        }

        if (left != null) {
            tail.next = left;
        }
        if (right != null) {
            tail.next = right;
        }
        return dummy.next;
    }
}
`,
      },
    ],
  },
  {
    id: 'java-linked-list',
    title: 'Java Linked List Remove Duplicates',
    category: 'Java Data Structures',
    language: 'java',
    description: 'Builds a Java singly linked list on the heap, removes adjacent duplicates, and prints the list.',
    files: [
      {
        name: 'dupliactes.java',
        content: `public class dupliactes {
    static class Node {
        int data;
        Node next;

        Node(int data) {
            this.next = null;
            this.data = data;
        }

        public static Node removedulpiacte(Node head) {
            Node curr = head;
            Node dummpy = new Node(-1);
            Node tail = dummpy;
            while (curr != null && curr.next != null) {
                if (curr.data == curr.next.data) {
                    curr = curr.next;
                } else {
                    tail.next = curr;
                    tail = tail.next;
                    curr = curr.next;
                }
            }
            tail.next = curr;
            return dummpy.next;
        }
    }

    public static void main(String[] args) {
        Node head = new Node(10);
        head.next = new Node(20);
        head.next.next = new Node(20);
        head.next.next.next = new Node(30);
        head.next.next.next.next = new Node(40);
        head.next.next.next.next.next = new Node(40);

        head = Node.removedulpiacte(head);

        Node curr = head;
        while (curr != null) {
            System.out.println(curr.data);
            curr = curr.next;
        }
    }
}
`,
      },
    ],
  },
  {
    id: 'js-linked-list',
    title: 'JavaScript (ES2025) Linked List & Heap Graph',
    category: 'JavaScript ES2025',
    language: 'javascript',
    description: 'Builds Node instances on the Heap with head, tail, and next pointer arrows in real V8 JavaScript.',
    defaultWatches: ['head.data', 'tail.data'],
    files: [
      {
        name: 'main.js',
        content: `class Node {
  constructor(data) {
    this.data = data;
    this.next = null;
  }
}

const values = [1, 2, 3, 4];
let head = null;
let tail = null;

for (let i = 0; i < values.length; i++) {
  const newNode = new Node(values[i]);
  if (head === null) {
    head = newNode;
    tail = newNode;
  } else {
    tail.next = newNode;
    tail = newNode;
  }
}

let curr = head;
let sum = 0;
while (curr !== null) {
  sum += curr.data;
  console.log("Visited node:", curr.data, "running sum =", sum);
  curr = curr.next;
}
console.log("Final Linked List Sum =", sum);
`,
      },
    ],
  },
];

